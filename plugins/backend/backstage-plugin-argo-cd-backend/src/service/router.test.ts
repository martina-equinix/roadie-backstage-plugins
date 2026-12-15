import { mockServices } from '@backstage/backend-test-utils';

import { createRouter } from './router';
import express, { Express } from 'express';
import { ConfigReader } from '@backstage/config';
import request from 'supertest';
import fetchMock from 'jest-fetch-mock';
import { timer } from './timer.services';
import { mocked } from 'jest-mock';
import { ArgoServiceApi } from './types';

const mockDeleteApp = jest.fn();
const mockDeleteProject = jest.fn();
const mockGetArgoAppData = jest.fn();
const mockGetArgoToken = jest.fn();
const mockCreateArgoProject = jest.fn();
const mockCreateArgoApplication = jest.fn();
const mockDeleteAppandProject = jest.fn();
const mockGetArgoInstanceArray = jest.fn();
const mockUpdateArgoProjectAndApp = jest.fn();
const mockGetArgoApplicationInfo = jest.fn();
const mockTerminateArgoAppOperation = jest.fn();
const mockResyncAppOnAllArgos = jest.fn();
const mockSyncArgoAppAsUser = jest.fn();
const ArgoService = {
  deleteApp: mockDeleteApp,
  deleteProject: mockDeleteProject,
  getArgoAppData: mockGetArgoAppData,
  getArgoToken: mockGetArgoToken,
  createArgoProject: mockCreateArgoProject,
  createArgoApplication: mockCreateArgoApplication,
  deleteAppandProject: mockDeleteAppandProject,
  getArgoInstanceArray: mockGetArgoInstanceArray,
  updateArgoProjectAndApp: mockUpdateArgoProjectAndApp,
  getArgoApplicationInfo: mockGetArgoApplicationInfo,
  terminateArgoAppOperation: mockTerminateArgoAppOperation,
  resyncAppOnAllArgos: mockResyncAppOnAllArgos,
  syncArgoAppAsUser: mockSyncArgoAppAsUser,
};
jest.mock('./timer.services');

const logger = mockServices.logger.mock();
const config = ConfigReader.fromConfigs([
  {
    context: '',
    data: {
      argocd: {
        username: 'testusername',
        password: 'testpassword',
        appLocatorMethods: [
          {
            type: 'config',
            instances: [
              {
                name: 'argoInstance1',
                url: 'https://argoInstance1.com',
                username: 'testusername',
                password: 'testpassword',
                token: 'token',
              },
              {
                name: 'argoInstance2',
                url: 'https://argoInstance2.com',
              },
            ],
          },
        ],
      },
    },
  },
]);
describe('router', () => {
  let app: Express;
  beforeEach(async () => {
    const router = await createRouter({
      config,
      logger,
      argocdService: ArgoService as unknown as ArgoServiceApi,
    });
    app = express().use(router);
    mocked(timer).mockResolvedValue(0);
    fetchMock.resetMocks();
    mockDeleteProject.mockReset();
    mockDeleteApp.mockReset();
    mockGetArgoAppData.mockReset();
  });

  it('returns the requested data', async () => {
    mockGetArgoInstanceArray.mockReturnValue([
      {
        name: 'argoInstance1',
        url: 'https://argoInstance1.com',
        token: 'token',
        username: 'username',
        password: 'password',
      },
      {
        name: 'argoInstance2',
        url: 'https://argoInstance2.com',
        token: 'token',
        username: 'username',
        password: 'password',
      },
    ]);
    const response = await request(app).post('/createArgo').send({
      clusterName: 'argoInstance1',
      namespace: 'test-namespace',
      projectName: 'test-project',
      appName: 'test-app-nonprod',
      sourceRepo: 'test-repo',
      sourcePath: 'k8s/test',
      labelValue: 'test-app',
    });

    expect(mockCreateArgoProject).toHaveBeenCalledTimes(1);
    expect(mockCreateArgoApplication).toHaveBeenCalledTimes(1);
    expect(response.body).toMatchObject({
      argoAppName: 'test-app-nonprod',
      argoProjectName: 'test-project',
      kubernetesNamespace: 'test-namespace',
    });
  });

  it('checks to see if source already exists in argo', async () => {
    mockGetArgoInstanceArray.mockReturnValue([
      {
        name: 'argoInstance1',
        url: 'https://argoInstance1.com',
        token: 'token',
        username: 'username',
        password: 'password',
      },
      {
        name: 'argoInstance2',
        url: 'https://argoInstance2.com',
        token: 'token',
        username: 'username',
        password: 'password',
      },
    ]);
    mockGetArgoToken.mockReturnValue('token');
    mockGetArgoAppData.mockReturnValue({
      items: [
        {
          metadata: {
            name: 'testAppName',
            namespace: 'testNamespace',
          },
          spec: {
            source: {
              repoURL: 'test.repo.url',
              path: 'source/path',
            },
          },
        },
        {
          metadata: {
            name: 'testAppName2',
            namespace: 'testNamespace2',
          },
          spec: {
            source: {
              repoURL: 'test.repo.url.two',
              path: 'source/path',
            },
          },
        },
      ],
    });

    const response = await request(app).get(
      '/argoInstance/argoInstance1/repo/testrepo/source/testsource',
    );
    expect(response.body).toEqual(false);

    const response2 = await request(app).get(
      '/argoInstance/argoInstance1/repo/test.repo.url/source/source%2Fpath',
    );
    expect(response2.body).toEqual(true);
  });

  it('delete sends back status of app and project deletion', async () => {
    mockDeleteAppandProject.mockResolvedValue({
      deleteAppDetails: {
        status: 'success',
        message: 'application is deleted successfully',
      },
      deleteProjectDetails: {
        status: 'failed',
        message: 'error deleting project',
      },
    });

    const response = await request(app).delete(
      '/argoInstance/argoInstance1/applications/appName',
    );
    expect(response.body).toMatchObject({
      deleteAppDetails: {
        status: 'success',
        message: 'application is deleted successfully',
      },
      deleteProjectDetails: {
        status: 'failed',
        message: 'error deleting project',
      },
    });
  });

  it('passes terminate operation flag', async () => {
    mockDeleteAppandProject.mockReturnValue({});

    await request(app).delete(
      '/argoInstance/argoInstance1/applications/appName?terminateOperation=true',
    );

    expect(mockDeleteAppandProject).toHaveBeenCalledWith({
      argoAppName: 'appName',
      argoInstanceName: 'argoInstance1',
      terminateOperation: true,
    });
  });

  describe('/updateArgo/:argoAppName', () => {
    let data: object;
    beforeEach(() => {
      jest.clearAllMocks();
      data = {
        clusterName: 'argoInstance1',
        namespace: 'namespace',
        projectName: 'projectName',
        appName: 'appName',
        labelValue: 'labelValue',
        sourceRepo: 'sourceRepo',
        sourcePath: 'sourcePath',
      };
      mockGetArgoInstanceArray.mockReturnValue([
        {
          name: 'argoInstance1',
          url: 'https://argoInstance1.com',
          username: 'testusername',
          password: 'testpassword',
          token: 'token',
        },
        {
          name: 'argoInstance2',
          url: 'https://argoInstance2.com',
        },
      ]);
    });
    it('gets argo token if no token in matched instance', async () => {
      await request(app)
        .put('/updateArgo/test')
        .send({ ...data, clusterName: 'argoInstance2' });

      expect(mockGetArgoToken).toHaveBeenCalledWith({
        name: 'argoInstance2',
        url: 'https://argoInstance2.com',
      });
    });

    it('sends 500 on unmatched instance', async () => {
      const res = await request(app)
        .put('/updateArgo/test')
        .send({ ...data, clusterName: 'argoInstance3' });

      expect(res.status).toBe(500);
    });

    it('calls updateArgoProjectAndApp', async () => {
      await request(app).put('/updateArgo/test').send(data);

      expect(mockUpdateArgoProjectAndApp).toHaveBeenCalledTimes(1);
      expect(mockUpdateArgoProjectAndApp).toHaveBeenCalledWith({
        instanceConfig: {
          name: 'argoInstance1',
          url: 'https://argoInstance1.com',
          username: 'testusername',
          password: 'testpassword',
          token: 'token',
        },
        argoToken: 'token',
        projectName: 'projectName',
        appName: 'appName',
        namespace: 'namespace',
        sourceRepo: 'sourceRepo',
        sourcePath: 'sourcePath',
        labelValue: 'labelValue',
      });
    });

    it('sends 500 on failed update', async () => {
      mockUpdateArgoProjectAndApp.mockRejectedValueOnce({});
      const res = await request(app).put('/updateArgo/test').send(data);
      expect(res.status).toBe(500);
    });

    it('sends 200 on update success', async () => {
      const res = await request(app).put('/updateArgo/test').send(data);
      expect(res.status).toBe(200);
      expect(res.body).toStrictEqual({
        argoProjectName: 'projectName',
        argoAppName: 'appName',
        kubernetesNamespace: 'namespace',
      });
    });
  });

  describe('/argoInstance/:argoInstanceName/applications/:argoAppName', () => {
    it('fails to get argo application because of some error', async () => {
      mockGetArgoApplicationInfo.mockRejectedValueOnce(new Error('error'));
      const resp = await request(app).get(
        '/argoInstance/argoInstance1/applications/application',
      );

      expect(resp.status).toBe(500);
    });

    it('succeeds in finding argo application', async () => {
      const mockedResponseObj = {
        statusCode: 200,
        metadata: { name: 'application' },
      };

      mockGetArgoApplicationInfo.mockResolvedValueOnce(mockedResponseObj);
      const resp = await request(app).get(
        '/argoInstance/argoInstance1/applications/application',
      );

      expect(resp.body).toEqual(
        expect.objectContaining({ metadata: { name: 'application' } }),
      );
      expect(resp.status).toBe(200);
    });

    it('returns no argo application because not found', async () => {
      const mockedResponseObj = {
        statusCode: 404,
        error: 'error',
        message: 'message',
      };

      mockGetArgoApplicationInfo.mockResolvedValueOnce(mockedResponseObj);
      const resp = await request(app).get(
        '/argoInstance/argoInstance1/applications/application',
      );

      expect(resp.body).toEqual(
        expect.objectContaining({ error: 'error', message: 'message' }),
      );
      expect(resp.status).toBe(404);
    });
  });

  describe('POST /sync', () => {
    it('succeeds in syncing argo application', async () => {
      const mockedResponseObj = {
        status: 'Success',
        message: 'Re-synced application on argoInstance',
      };
      mockResyncAppOnAllArgos.mockResolvedValueOnce(mockedResponseObj);

      const resp = await request(app).post('/sync').send({
        appSelector: 'backstage-name:application',
        terminateOperation: true,
      });

      expect(resp.body).toEqual(
        expect.objectContaining({
          status: 'Success',
          message: 'Re-synced application on argoInstance',
        }),
      );
      expect(resp.status).toBe(200);
    });

    it('fails to sync because of some error', async () => {
      const mockedResponseObj = {
        message: 'Failed to sync your app, backstage-name:application.',
        status: 500,
      };
      mockResyncAppOnAllArgos.mockRejectedValueOnce(new Error());

      const resp = await request(app).post('/sync').send({
        appSelector: 'backstage-name:application',
      });

      expect(resp.body).toEqual(mockedResponseObj);
    });

    it('succeeds in syncing multiple argo applications', async () => {
      const mockedResponseObj = {
        status: 'Success',
        message: 'Re-synced application on argoInstance',
      };
      mockResyncAppOnAllArgos.mockResolvedValueOnce([
        mockedResponseObj,
        mockedResponseObj,
      ]);

      const resp = await request(app).post('/sync').send({
        appSelector: 'backstage-name:application',
      });

      expect(resp.body).toEqual(
        expect.objectContaining([
          {
            status: 'Success',
            message: 'Re-synced application on argoInstance',
          },
          {
            status: 'Success',
            message: 'Re-synced application on argoInstance',
          },
        ]),
      );
      expect(resp.status).toBe(200);
    });
  });

  describe('POST /argoInstance/:argoInstanceName/applications/:argoAppName/sync', () => {
    const url = '/argoInstance/argoInstance1/applications/application/sync';

    beforeEach(() => {
      mockSyncArgoAppAsUser.mockReset();
      mockGetArgoToken.mockReset();
      mockGetArgoInstanceArray.mockReturnValue([
        { name: 'argoInstance1', url: 'https://argoInstance1.com' },
      ]);
    });

    it('returns 401 without a user token and never uses the instance token', async () => {
      const resp = await request(app).post(url);

      expect(resp.status).toBe(401);
      expect(mockSyncArgoAppAsUser).not.toHaveBeenCalled();
      expect(mockGetArgoToken).not.toHaveBeenCalled();
    });

    it('returns 501 when the service cannot sync as a user', async () => {
      const unsupportedApp = express().use(
        await createRouter({
          config,
          logger,
          argocdService: {
            ...ArgoService,
            syncArgoAppAsUser: undefined,
          } as unknown as ArgoServiceApi,
        }),
      );
      const resp = await request(unsupportedApp)
        .post(url)
        .set('x-argocd-authorization', 'Bearer userToken');

      expect(resp.status).toBe(501);
    });

    it('returns 404 for an unknown instance', async () => {
      const resp = await request(app)
        .post('/argoInstance/unknown/applications/application/sync')
        .set('x-argocd-authorization', 'Bearer userToken');

      expect(resp.status).toBe(404);
      expect(mockSyncArgoAppAsUser).not.toHaveBeenCalled();
    });

    it('syncs with the user token and namespace', async () => {
      mockSyncArgoAppAsUser.mockResolvedValueOnce({
        statusCode: 200,
        status: 'Success',
        message: 'Re-synced application on argoInstance1',
      });

      const resp = await request(app)
        .post(`${url}?appNamespace=argocd`)
        .set('x-argocd-authorization', 'Bearer userToken');

      expect(resp.status).toBe(200);
      expect(resp.body.status).toBe('Success');
      expect(mockSyncArgoAppAsUser).toHaveBeenCalledWith({
        argoInstance: {
          name: 'argoInstance1',
          url: 'https://argoInstance1.com',
        },
        appName: 'application',
        appNamespace: 'argocd',
        userToken: 'userToken',
      });
    });

    it('forwards the Argo CD status when the user is not permitted', async () => {
      mockSyncArgoAppAsUser.mockResolvedValueOnce({
        statusCode: 403,
        status: 'Failure',
        message: 'permission denied',
      });

      const resp = await request(app)
        .post(url)
        .set('x-argocd-authorization', 'Bearer userToken');

      expect(resp.status).toBe(403);
      expect(resp.body.message).toBe('permission denied');
    });

    it.each([
      [401, 403],
      [404, 404],
      [500, 502],
      [502, 502],
    ])(
      'maps an Argo CD %i to a %i so it is not mistaken for a Backstage error',
      async (upstream, expected) => {
        mockSyncArgoAppAsUser.mockResolvedValueOnce({
          statusCode: upstream,
          status: 'Failure',
          message: 'nope',
        });

        const resp = await request(app)
          .post(url)
          .set('x-argocd-authorization', 'Bearer userToken');

        expect(resp.status).toBe(expected);
        expect(resp.body.message).toBe('nope');
        expect(resp.body.reason).toBe(
          upstream === 401 ? 'token-rejected' : undefined,
        );
      },
    );

    it('rejects a repeated appNamespace instead of dropping it', async () => {
      const resp = await request(app)
        .post(`${url}?appNamespace=a&appNamespace=b`)
        .set('x-argocd-authorization', 'Bearer userToken');

      expect(resp.status).toBe(400);
      expect(mockSyncArgoAppAsUser).not.toHaveBeenCalled();
    });

    it('rejects application names that would alter the request path', async () => {
      const resp = await request(app)
        .post('/argoInstance/argoInstance1/applications/%2E%2E/sync')
        .set('x-argocd-authorization', 'Bearer userToken');

      expect(resp.status).toBe(400);
      expect(mockSyncArgoAppAsUser).not.toHaveBeenCalled();
    });
  });

  describe('DELETE /argoInstance/:argoInstanceName/applications/:argoAppName/operation', () => {
    it('succeeds in terminating current operation', async () => {
      const mockedResponseObj = {
        statusCode: 200,
        body: {},
      };
      mockTerminateArgoAppOperation.mockResolvedValueOnce(mockedResponseObj);

      const resp = await request(app).delete(
        '/argoInstance/argoInstance1/applications/application/operation',
      );

      expect(resp.body).toEqual(expect.objectContaining({}));
      expect(resp.status).toBe(200);
    });

    it('fails in terminating current operation because of some error', async () => {
      mockTerminateArgoAppOperation.mockResolvedValueOnce(new Error('error'));
      const resp = await request(app).delete(
        '/argoInstance/argoInstance1/applications/application/operation',
      );

      expect(resp.status).toBe(500);
    });
  });
});
