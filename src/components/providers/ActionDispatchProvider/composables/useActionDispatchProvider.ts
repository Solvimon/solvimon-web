import { ACTION_DISPATCHER_PROVIDER_INJECTION_KEY } from '@/components/providers/ActionDispatchProvider/ActionDispatchProvider.lib';
import { useLogger } from '@/components/providers/LoggerProvider/composables/useLogger';
import { usePortalScopes } from '@/composables/usePortalScopes';
import type { ActionRequestDetail } from '@/public/core/action-request.types';
import { ACTION_REQUEST_REQUIREMENTS } from '@/scopes/portalScopeRequirements';
import { injectOrThrow } from '@/utils/component';

export function useActionDispatchProvider() {
    const dispatch = injectOrThrow(ACTION_DISPATCHER_PROVIDER_INJECTION_KEY, 'dispatchAction');
    const { isGranted } = usePortalScopes();
    const logger = useLogger();

    /** Whether the portal_url's scope lets the host open the action's destination. */
    const canRequestAction = (action: ActionRequestDetail['action']): boolean =>
        isGranted(ACTION_REQUEST_REQUIREMENTS[action]);

    /**
     * Asks the host to handle the action. A control for an action the scope does not allow is not
     * rendered; this keeps a handler that runs anyway from asking the host for it.
     */
    const dispatchAction = (detail: ActionRequestDetail): void => {
        if (!canRequestAction(detail.action)) {
            logger.warn('PORTAL_SCOPE_DENIED', 'The portal_url scope does not allow this action', {
                action: detail.action,
            });
            return;
        }
        dispatch(detail);
    };

    return { dispatchAction, canRequestAction };
}
