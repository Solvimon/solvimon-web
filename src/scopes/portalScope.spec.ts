import { describe, expect, it } from 'vitest';
import type {
    CustomerEditableField,
    CustomerPortalScope,
    InvoicePortalScope,
} from '@solvimon/solvimon-types';
import {
    getGrantedFields,
    getListableSubscriptionStatuses,
    isGranted,
    isRequestGranted,
    pickGrantedFields,
    getPortalObjectScope,
} from './portalScope';
import { ACTION_REQUEST_SCOPE_CHECKS } from './portalScopeChecks';
import { createTestPortalObject } from '@/test-utils/portalObjectFixture';
import type { PortalObject } from '@/types/portalObject';

const readOnlyDrafts: CustomerPortalScope = {
    portal_url: { view: {} },
    customer: { view: {} },
    pricing_plan_subscription: { view_list: { statuses: ['DRAFT'] } },
};

describe('getPortalObjectScope', () => {
    it('reads customer.scope of a CUSTOMER portal_url', () => {
        const portalObject = createTestPortalObject();
        portalObject.customer.scope = readOnlyDrafts;
        expect(getPortalObjectScope(portalObject)).toBe(readOnlyDrafts);
    });

    it.each(['PAY_INVOICE', 'INVOICE'] as const)(
        'reads invoice.scope of a %s portal_url',
        (type) => {
            const scope: InvoicePortalScope = { invoice: { view: {} } };
            expect(
                getPortalObjectScope({
                    object_type: 'PORTAL_URL',
                    id: 'purl_pay',
                    type,
                    status: 'PUBLISHED',
                    created_at: '2026-12-01T00:00:00Z',
                    embedded: false,
                    token: 'token',
                    url: 'https://portal.example/pay',
                    customer_id: 'cust_1',
                    invoice: { id: 'invo_1', scope },
                }),
            ).toBe(scope);
        },
    );

    it('keeps an empty scope, which grants nothing', () => {
        const portalObject = createTestPortalObject();
        portalObject.customer.scope = {};
        expect(getPortalObjectScope(portalObject)).toEqual({});
        expect(isGranted(getPortalObjectScope(portalObject), { action: 'customer.view' })).toBe(
            false,
        );
    });

    it('has no scope for a portal type the SDK does not know yet', () => {
        const newerType = { ...createTestPortalObject(), type: 'QUOTE_VERSION' };
        expect(getPortalObjectScope(newerType as unknown as PortalObject)).toBeUndefined();
    });

    it('has no scope for a portal object without one, or without a portal object', () => {
        const portalObject = createTestPortalObject();
        delete portalObject.customer.scope;
        expect(getPortalObjectScope(portalObject)).toBeUndefined();
        expect(getPortalObjectScope(undefined)).toBeUndefined();
    });

    it('has no scope for a trimmed portal object without a customer', () => {
        const { customer: _customer, ...trimmed } = createTestPortalObject();
        expect(getPortalObjectScope(trimmed as unknown as PortalObject)).toBeUndefined();
    });
});

describe('isGranted', () => {
    it('grants everything without a scope', () => {
        expect(isGranted(undefined, { action: 'customer.edit', field: 'email' })).toBe(true);
    });

    it('denies an absent resource and an absent action', () => {
        const scope: CustomerPortalScope = { customer: { view: {} } };
        expect(isGranted(scope, { action: 'customer.view' })).toBe(true);
        expect(isGranted(scope, { action: 'customer.edit' })).toBe(false);
        expect(isGranted(scope, { action: 'customer.view_wallet_balances' })).toBe(false);
        expect(isGranted(scope, { action: 'invoice.view' })).toBe(false);
    });

    it('reads an invoice scope, which has no customer resources', () => {
        const scope: InvoicePortalScope = { invoice: { view: {} } };
        expect(isGranted(scope, { action: 'invoice.view' })).toBe(true);
        expect(isGranted(scope, { action: 'customer.view' })).toBe(false);
        expect(isGranted(scope, { action: 'pricing_plan_subscription.view_list' })).toBe(false);
    });

    it('grants a restricted subscription list only the statuses it allows', () => {
        const action = 'pricing_plan_subscription.view_list';
        expect(isGranted(readOnlyDrafts, { action })).toBe(true);
        expect(isGranted(readOnlyDrafts, { action, statuses: ['DRAFT'] })).toBe(true);
        expect(isGranted(readOnlyDrafts, { action, statuses: ['ACTIVE'] })).toBe(false);
        expect(isGranted(readOnlyDrafts, { action, statuses: ['DRAFT', 'ACTIVE'] })).toBe(false);
    });

    it('grants an unrestricted subscription list every status', () => {
        const scope: CustomerPortalScope = { pricing_plan_subscription: { view_list: {} } };
        expect(
            isGranted(scope, {
                action: 'pricing_plan_subscription.view_list',
                statuses: ['ACTIVE', 'VOID'],
            }),
        ).toBe(true);
    });

    it('grants a payment only in a granted context, reading a stored INVOICE as PAY_INVOICE', () => {
        const legacy: CustomerPortalScope = {
            payment: { authorize: { context_types: ['INVOICE'] } },
        };
        const action = 'payment.authorize';
        expect(isGranted(legacy, { action, contextType: 'PAY_INVOICE' })).toBe(true);
        expect(isGranted(legacy, { action, contextType: 'CHARGE_ON_DEMAND' })).toBe(false);
    });

    it('grants an edit of a field only when the grant lists it', () => {
        const scope: CustomerPortalScope = { customer: { edit: { fields: ['email'] } } };
        expect(isGranted(scope, { action: 'customer.edit' })).toBe(true);
        expect(isGranted(scope, { action: 'customer.edit', field: 'email' })).toBe(true);
        expect(isGranted(scope, { action: 'customer.edit', field: 'locale' })).toBe(false);
    });

    it('passes all of a list, or any of one', () => {
        const scope: CustomerPortalScope = { invoice: { view: {} } };
        const view = { action: 'invoice.view' } as const;
        const download = { action: 'invoice.download' } as const;
        expect(isGranted(scope, { all: [view, download] })).toBe(false);
        expect(isGranted(scope, { any: [view, download] })).toBe(true);
        expect(isGranted(scope, { any: [] })).toBe(false);
        expect(isGranted(scope, { all: [] })).toBe(true);
    });

    it('lets an invoice be paid only with the invoice, the ways to pay and the payment granted', () => {
        const pay = ACTION_REQUEST_SCOPE_CHECKS['pay-invoice'];
        const invoice = { view: {} };
        const authorize = { context_types: ['PAY_INVOICE' as const] };
        expect(isGranted({ invoice }, pay)).toBe(false);
        expect(isGranted({ invoice, payment: { authorize } }, pay)).toBe(false);
        expect(isGranted({ invoice, payment: { authorize, view_method_options: {} } }, pay)).toBe(
            true,
        );
    });

    it('holds paying the own invoice of a PAY_INVOICE portal_url to the same check', () => {
        const pay = ACTION_REQUEST_SCOPE_CHECKS['pay-invoice'];
        const scopeOf = (payment: InvoicePortalScope['payment']) =>
            getPortalObjectScope({
                type: 'PAY_INVOICE',
                invoice: { id: 'invo_1', scope: { invoice: { view: {} }, payment } },
            } as unknown as PortalObject);
        const authorize = { context_types: ['PAY_INVOICE' as const] };
        expect(isGranted(scopeOf({ authorize }), pay)).toBe(false);
        expect(isGranted(scopeOf({ authorize, view_method_options: {} }), pay)).toBe(true);
    });

    it('lets a subscription be managed only with the stored methods that pay for a change', () => {
        const manage = ACTION_REQUEST_SCOPE_CHECKS['manage-subscription'];
        const scope: CustomerPortalScope = {
            pricing_plan_subscription: { view: {} },
            pricing_plan_schedule: { create: {} },
            invoice: { preview: {} },
        };
        expect(isGranted(scope, manage)).toBe(false);
        expect(isGranted({ ...scope, payment_method: { view_list: {} } }, manage)).toBe(true);
    });

    it('lets billing information be edited only with a field of its form granted', () => {
        const edit = ACTION_REQUEST_SCOPE_CHECKS['edit-billing-information'];
        const editing = (fields: CustomerEditableField[]): CustomerPortalScope => ({
            customer: { view: {}, edit: { fields } },
        });
        expect(isGranted(editing(['locale', 'timezone']), edit)).toBe(false);
        expect(isGranted(editing(['organization.tax_ids']), edit)).toBe(true);
    });
});

describe('getListableSubscriptionStatuses', () => {
    it('lists the granted statuses, and none without a scope or a restriction', () => {
        expect(getListableSubscriptionStatuses(undefined)).toBeUndefined();
        expect(
            getListableSubscriptionStatuses({ pricing_plan_subscription: { view_list: {} } }),
        ).toBeUndefined();
        expect(getListableSubscriptionStatuses(readOnlyDrafts)).toEqual(['DRAFT']);
    });
});

describe('isRequestGranted', () => {
    const action = 'pricing_plan_subscription.view_list';

    it('lets a restricted list through only when it selects granted statuses, and at least one', () => {
        expect(isRequestGranted(readOnlyDrafts, action, { query: { statuses: ['DRAFT'] } })).toBe(
            true,
        );
        expect(isRequestGranted(readOnlyDrafts, action, { query: { status: 'DRAFT' } })).toBe(true);
        expect(
            isRequestGranted(readOnlyDrafts, action, { query: { statuses: ['DRAFT', 'ACTIVE'] } }),
        ).toBe(false);
        expect(isRequestGranted(readOnlyDrafts, action, { query: {} })).toBe(false);
    });

    it('lets a payment through only in a granted context', () => {
        const scope: CustomerPortalScope = {
            payment: { authorize: { context_types: ['PAY_INVOICE'] } },
        };
        const body = (type: string) => ({ context: { type } });
        expect(isRequestGranted(scope, 'payment.authorize', { body: body('PAY_INVOICE') })).toBe(
            true,
        );
        expect(isRequestGranted(scope, 'payment.authorize', { body: body('INVOICE') })).toBe(true);
        expect(
            isRequestGranted(scope, 'payment.authorize', { body: body('CHARGE_ON_DEMAND') }),
        ).toBe(false);
        expect(isRequestGranted(scope, 'payment.authorize', { body: {} })).toBe(false);
    });

    it('leaves the fields of an edit body to the API', () => {
        const scope: CustomerPortalScope = { customer: { edit: { fields: ['email'] } } };
        expect(isRequestGranted(scope, 'customer.edit', { body: { locale: 'nl-NL' } })).toBe(true);
        expect(isRequestGranted({}, 'customer.edit', { body: { email: 'a@b.c' } })).toBe(false);
    });
});

describe('getGrantedFields and pickGrantedFields', () => {
    const scope: CustomerPortalScope = {
        customer: { edit: { fields: ['email', 'organization.registered_address.city'] } },
    };

    it('lists the granted fields, none when editing is denied, any without a scope', () => {
        expect(getGrantedFields(scope, 'customer.edit')).toEqual(
            new Set(['email', 'organization.registered_address.city']),
        );
        expect(getGrantedFields(scope, 'shipping_address.edit')).toEqual(new Set());
        expect(getGrantedFields(undefined, 'customer.edit')).toBeUndefined();
    });

    it('keeps only the granted fields of a body, nested ones by their path', () => {
        const body = {
            email: 'a@b.c',
            locale: 'nl-NL',
            organization: {
                legal_name: 'Acme',
                tax_ids: [{ type: 'EU_VAT', id: 'NL1' }],
                registered_address: { city: 'Utrecht', line1: 'Main 1' },
            },
        };
        expect(pickGrantedFields(body, getGrantedFields(scope, 'customer.edit'))).toEqual({
            email: 'a@b.c',
            organization: { registered_address: { city: 'Utrecht' } },
        });
        expect(pickGrantedFields(body, undefined)).toBe(body);
    });

    it('keeps an object whole when its own path is granted', () => {
        const body = {
            bank_account: { type: 'IBAN', iban: 'NL00' },
            custom_fields: {},
            name: 'Main',
        };
        expect(pickGrantedFields(body, new Set(['bank_account', 'custom_fields']))).toEqual({
            bank_account: { type: 'IBAN', iban: 'NL00' },
            custom_fields: {},
        });
    });
});
