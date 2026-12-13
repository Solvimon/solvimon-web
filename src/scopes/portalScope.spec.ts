import { describe, expect, it } from 'vitest';
import type { CustomerPortalScope, InvoicePortalScope } from '@solvimon/solvimon-types';
import {
    getAllowedSubscriptionStatuses,
    getPortalScopeEditableFields,
    getPortalUrlScope,
    isPaymentContextAllowed,
    isPortalScopeOperationAllowed,
    isPortalScopeRequirementMet,
} from './portalScope';
import { ACTION_REQUEST_REQUIREMENTS } from './portalScopeRequirements';
import {
    getEditableFields,
    isEditAllowed,
    isEditableField,
    pickEditableFields,
} from './portalScopeFields';

const readOnlyDrafts: CustomerPortalScope = {
    portal_url: { view: {} },
    customer: { view: {} },
    pricing_plan_subscription: { view_list: { statuses: ['DRAFT'] } },
};

describe('getPortalUrlScope', () => {
    it('reads customer.scope from a CUSTOMER portal_url', () => {
        expect(getPortalUrlScope({ type: 'CUSTOMER', customer: { scope: readOnlyDrafts } })).toBe(
            readOnlyDrafts,
        );
    });

    it('reads invoice.scope from a PAY_INVOICE portal_url', () => {
        const scope: InvoicePortalScope = { invoice: { view: {} } };
        expect(getPortalUrlScope({ type: 'PAY_INVOICE', invoice: { id: 'invo_1', scope } })).toBe(
            scope,
        );
    });

    it('keeps an explicit empty policy, which denies everything', () => {
        expect(getPortalUrlScope({ type: 'CUSTOMER', customer: { scope: {} } })).toEqual({});
    });

    it('has no policy for a portal object read without one', () => {
        expect(getPortalUrlScope({ type: 'CUSTOMER', customer: { display: {} } })).toBeUndefined();
        expect(getPortalUrlScope({ type: 'CHECKOUT_SESSION' })).toBeUndefined();
    });
});

describe('isPortalScopeOperationAllowed', () => {
    it('denies an absent resource, an absent action and a null action', () => {
        const policy: CustomerPortalScope = { customer: { view: {}, edit: null } };
        expect(isPortalScopeOperationAllowed(policy, 'customer.view')).toBe(true);
        expect(isPortalScopeOperationAllowed(policy, 'customer.edit')).toBe(false);
        expect(isPortalScopeOperationAllowed(policy, 'customer.view_wallet_balances')).toBe(false);
        expect(isPortalScopeOperationAllowed(policy, 'invoice.view')).toBe(false);
        expect(isPortalScopeOperationAllowed({}, 'customer.view')).toBe(false);
    });

    it('lets a restricted subscription list select only allowed statuses, and at least one', () => {
        const op = 'pricing_plan_subscription.view_list';
        expect(isPortalScopeOperationAllowed(readOnlyDrafts, op)).toBe(true);
        expect(
            isPortalScopeOperationAllowed(readOnlyDrafts, op, { query: { statuses: ['DRAFT'] } }),
        ).toBe(true);
        expect(
            isPortalScopeOperationAllowed(readOnlyDrafts, op, { query: { status: 'DRAFT' } }),
        ).toBe(true);
        expect(
            isPortalScopeOperationAllowed(readOnlyDrafts, op, {
                query: { statuses: ['DRAFT', 'ACTIVE'] },
            }),
        ).toBe(false);
        expect(
            isPortalScopeOperationAllowed(readOnlyDrafts, op, { query: { customer_id: 'c' } }),
        ).toBe(false);
    });

    it('lets an unrestricted subscription list select anything', () => {
        const policy: CustomerPortalScope = { pricing_plan_subscription: { view_list: {} } };
        expect(
            isPortalScopeOperationAllowed(policy, 'pricing_plan_subscription.view_list', {
                query: {},
            }),
        ).toBe(true);
    });

    it('treats INVOICE and PAY_INVOICE payment contexts as one', () => {
        const policy: InvoicePortalScope = {
            payment: { authorize: { context_types: ['PAY_INVOICE'] } },
        };
        expect(isPaymentContextAllowed(policy, 'INVOICE')).toBe(true);
        expect(isPaymentContextAllowed(policy, 'CHARGE_ON_DEMAND')).toBe(false);
        expect(
            isPortalScopeOperationAllowed(policy, 'payment.authorize', { body: { amount: 1 } }),
        ).toBe(false);
    });
});

describe('field-restricted edits', () => {
    const policy: CustomerPortalScope = {
        customer: { edit: { fields: ['email', 'organization.registered_address.city'] } },
    };
    const edit = (body: unknown) =>
        isPortalScopeOperationAllowed(policy, 'customer.edit', { body });

    it('allows granted fields, nested ones by their path, and the object type', () => {
        expect(edit({ email: 'a@b.c' })).toBe(true);
        expect(edit({ organization: { registered_address: { city: 'Utrecht' } } })).toBe(true);
        expect(edit({ object_type: 'CUSTOMER', email: null })).toBe(true);
    });

    it('refuses other fields, dotted keys and replacing a partly granted container', () => {
        expect(edit({ locale: 'nl-NL' })).toBe(false);
        expect(edit({ 'organization.registered_address.city': 'Utrecht' })).toBe(false);
        expect(edit({ organization: { registered_address: null } })).toBe(false);
        expect(edit({ organization: null })).toBe(false);
        expect(edit('email')).toBe(false);
    });

    it('expands wildcards against the catalogue', () => {
        const wildcard: CustomerPortalScope = {
            customer: { edit: { fields: ['organization.registered_address.*'] } },
        };
        expect(getPortalScopeEditableFields(wildcard, 'customer')).toEqual(
            new Set([
                'organization.registered_address.line1',
                'organization.registered_address.line2',
                'organization.registered_address.city',
                'organization.registered_address.postal_code',
                'organization.registered_address.state',
                'organization.registered_address.country',
            ]),
        );
        expect(
            isPortalScopeOperationAllowed(wildcard, 'customer.edit', {
                body: { organization: { registered_address: null } },
            }),
        ).toBe(true);
    });

    it('has no editable fields without an edit grant', () => {
        expect(getPortalScopeEditableFields({}, 'customer').size).toBe(0);
    });
});

describe('requirements', () => {
    it('needs every entry of a list and one of an anyOf', () => {
        const viewOnly: CustomerPortalScope = { pricing_plan_subscription: { view: {} } };
        const withSchedules: CustomerPortalScope = {
            pricing_plan_subscription: { view: {} },
            pricing_plan_schedule: { create: {} },
            invoice: { preview: {} },
        };
        const withoutPreview: CustomerPortalScope = {
            pricing_plan_subscription: { view: {} },
            pricing_plan_schedule: { create: {} },
        };
        const manage = ACTION_REQUEST_REQUIREMENTS['manage-subscription'];
        expect(isPortalScopeRequirementMet(viewOnly, manage)).toBe(false);
        expect(isPortalScopeRequirementMet(withoutPreview, manage)).toBe(false);
        expect(isPortalScopeRequirementMet(withSchedules, manage)).toBe(true);
    });
});

describe('getAllowedSubscriptionStatuses', () => {
    it('tells an unrestricted, a restricted and a denied list apart', () => {
        expect(
            getAllowedSubscriptionStatuses({ pricing_plan_subscription: { view_list: {} } }),
        ).toBe('any');
        expect(getAllowedSubscriptionStatuses(readOnlyDrafts)).toEqual(['DRAFT']);
        expect(getAllowedSubscriptionStatuses({})).toBeUndefined();
    });
});

describe('pickEditableFields', () => {
    const editable = getEditableFields('customer', ['email', 'organization.registered_address.*']);

    it('keeps only the granted leaves of a body, so the API accepts it', () => {
        const body = {
            type: 'ORGANIZATION',
            email: 'a@b.c',
            organization: {
                legal_name: 'Acme',
                tax_ids: [{ id: 'NL1', type: 'EU_VAT' }],
                registered_address: { line1: 'Main 1', city: 'Utrecht', country: 'NL' },
            },
        };

        const picked = pickEditableFields(body, editable);

        expect(picked).toEqual({
            email: 'a@b.c',
            organization: {
                registered_address: { line1: 'Main 1', city: 'Utrecht', country: 'NL' },
            },
        });
        expect(
            isEditAllowed('customer', ['email', 'organization.registered_address.*'], picked),
        ).toBe(true);
    });

    it('keeps a body whole when every field is editable', () => {
        const body = { type: 'INDIVIDUAL', email: 'a@b.c' };
        expect(pickEditableFields(body, 'any')).toBe(body);
    });
});

describe('isEditableField', () => {
    const editable = getEditableFields('customer', [
        'email',
        'organization.registered_address.city',
    ]);

    it('offers a control whose fields are all granted, and not one with only some', () => {
        expect(isEditableField('customer', editable, 'email')).toBe(true);
        expect(isEditableField('customer', editable, 'organization.registered_address.city')).toBe(
            true,
        );
        expect(isEditableField('customer', editable, 'organization.registered_address')).toBe(
            false,
        );
        expect(isEditableField('customer', editable, 'type')).toBe(false);
        expect(isEditableField('customer', 'any', 'type')).toBe(true);
    });
});

describe('a requirement for one kind of request', () => {
    it('needs the operation granted for that request', () => {
        const pay = ACTION_REQUEST_REQUIREMENTS['pay-invoice'];
        const forInvoices: CustomerPortalScope = {
            invoice: { view: {} },
            payment: { authorize: { context_types: ['PAY_INVOICE'] } },
        };
        const forTopUps: CustomerPortalScope = {
            invoice: { view: {} },
            payment: { authorize: { context_types: ['WALLET_TOP_UP'] } },
        };

        expect(isPortalScopeRequirementMet(forInvoices, pay)).toBe(true);
        expect(isPortalScopeRequirementMet(forTopUps, pay)).toBe(false);
    });
});
