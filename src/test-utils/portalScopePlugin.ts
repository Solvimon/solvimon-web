import { ref } from 'vue';
import type { Plugin } from 'vue';
import type { CustomerPortalScope } from '@solvimon/solvimon-types';
import { PORTAL_INJECTION_KEY } from '@/components/providers/PortalProvider/PortalProvider.lib';
import { createTestPortalObject } from '@/test-utils/portalObjectFixture';

/** For `global.plugins`: what is mounted reads this scope through `usePortalScope`. */
export const createPortalScopePlugin = (scope: CustomerPortalScope): Plugin => {
    const portalObject = createTestPortalObject();
    portalObject.customer.scope = scope;
    return { install: (app) => app.provide(PORTAL_INJECTION_KEY, ref(portalObject)) };
};
