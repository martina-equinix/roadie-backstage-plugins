import { ApiBlueprint, discoveryApiRef } from '@backstage/frontend-plugin-api';
import {
  ArgoCDApiClient,
  argoCDApiRef,
  argoCDAuthApiRef,
  noopArgoCDAuthApi,
} from '../api';
import { configApiRef, identityApiRef } from '@backstage/core-plugin-api';

export const argoCDAuthApiExtension = ApiBlueprint.make({
  name: 'auth',
  params: paramsFactory =>
    paramsFactory({
      api: argoCDAuthApiRef,
      deps: {},
      factory: () => noopArgoCDAuthApi,
    }),
});

/**
 * @alpha
 */
export const argoCDApiExtension = ApiBlueprint.make({
  params: paramsFactory =>
    paramsFactory({
      api: argoCDApiRef,
      deps: {
        discoveryApi: discoveryApiRef,
        identityApi: identityApiRef,
        configApi: configApiRef,
        authApi: argoCDAuthApiRef,
      },
      factory: ({ discoveryApi, identityApi, configApi, authApi }) =>
        new ArgoCDApiClient({
          discoveryApi,
          identityApi,
          authApi,
          backendBaseUrl: configApi.getString('backend.baseUrl'),
          useNamespacedApps: Boolean(
            configApi.getOptionalBoolean('argocd.namespacedApps'),
          ),
          searchInstances: Boolean(
            configApi.getOptionalConfigArray('argocd.appLocatorMethods')
              ?.length,
          ),
        }),
    }),
});
