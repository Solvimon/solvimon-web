import type {
    CustomerEditableField,
    PaymentAcceptorEditableField,
    PaymentMethodEditableField,
    PricingPlanScheduleEditableField,
    ShippingAddressEditableField,
} from '@solvimon/solvimon-types';

/** A resource whose edit grant lists the fields it may change. */
export type PortalScopeEditableResource =
    | 'customer'
    | 'shipping_address'
    | 'payment_method'
    | 'payment_acceptor'
    | 'pricing_plan_schedule';

interface EditableCatalog {
    /** Every concrete field path an edit grant can name, as the API's catalogue holds them. */
    fields: readonly string[];
    /** Containers whose other descendants must not be cleared along with the editable ones. */
    nonClearable: readonly string[];
}

const CUSTOMER_FIELDS = [
    'type',
    'email',
    'locale',
    'timezone',
    'notification_preferences',
    'custom_fields',
    'individual.name.first_name',
    'individual.name.last_name',
    'individual.name.infix',
    'individual.residential_address.line1',
    'individual.residential_address.line2',
    'individual.residential_address.city',
    'individual.residential_address.postal_code',
    'individual.residential_address.state',
    'individual.residential_address.country',
    'organization.legal_name',
    'organization.registration_number',
    'organization.tax_id',
    'organization.tax_ids',
    'organization.tax_exempt',
    'organization.tax_exempt_note',
    'organization.tax_registrations',
    'organization.registered_address.line1',
    'organization.registered_address.line2',
    'organization.registered_address.city',
    'organization.registered_address.postal_code',
    'organization.registered_address.state',
    'organization.registered_address.country',
] as const satisfies readonly CustomerEditableField[];

const SHIPPING_ADDRESS_FIELDS = [
    'reference',
    'description',
    'recipient.type',
    'recipient.phone_number',
    'recipient.email',
    'recipient.organization.company_name',
    'recipient.organization.attention_name',
    'recipient.individual.name.first_name',
    'recipient.individual.name.last_name',
    'recipient.individual.name.infix',
    'address.line1',
    'address.line2',
    'address.city',
    'address.postal_code',
    'address.state',
    'address.country',
] as const satisfies readonly ShippingAddressEditableField[];

const PAYMENT_METHOD_FIELDS = [
    'is_default',
    'status',
    'billing_address',
] as const satisfies readonly PaymentMethodEditableField[];

const PAYMENT_ACCEPTOR_FIELDS = [
    'type',
    'reference',
    'name',
    'description',
    'beneficiary_name',
    'status',
    'bank_account',
    'payment_gateway',
    'custom_redirect',
] as const satisfies readonly PaymentAcceptorEditableField[];

const PRICING_PLAN_SCHEDULE_FIELDS = [
    'seats_values',
    'enabled_pricings',
    'promotion_codes',
    'pricing_currency',
    'billing_period',
] as const satisfies readonly PricingPlanScheduleEditableField[];

/** Fails to compile when a catalogue above misses a field the API's catalogue has. */
type Covers<Listed, All> = [Exclude<All, Listed>] extends [never] ? true : never;
const catalogsAreComplete: [
    Covers<(typeof CUSTOMER_FIELDS)[number], CustomerEditableField>,
    Covers<(typeof SHIPPING_ADDRESS_FIELDS)[number], ShippingAddressEditableField>,
    Covers<(typeof PAYMENT_METHOD_FIELDS)[number], PaymentMethodEditableField>,
    Covers<(typeof PAYMENT_ACCEPTOR_FIELDS)[number], PaymentAcceptorEditableField>,
    Covers<(typeof PRICING_PLAN_SCHEDULE_FIELDS)[number], PricingPlanScheduleEditableField>,
] = [true, true, true, true, true];
void catalogsAreComplete;

const CATALOGS: Record<PortalScopeEditableResource, EditableCatalog> = {
    customer: { fields: CUSTOMER_FIELDS, nonClearable: ['organization'] },
    shipping_address: { fields: SHIPPING_ADDRESS_FIELDS, nonClearable: ['recipient'] },
    payment_method: { fields: PAYMENT_METHOD_FIELDS, nonClearable: [] },
    payment_acceptor: { fields: PAYMENT_ACCEPTOR_FIELDS, nonClearable: [] },
    pricing_plan_schedule: { fields: PRICING_PLAN_SCHEDULE_FIELDS, nonClearable: [] },
};

// Every API object sends back its type discriminator; it names the resource, not a field.
const OBJECT_TYPE_KEY = 'object_type';

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

/** The concrete fields a grant names, with `*` and `a.*` expanded against the catalogue. */
function expandGrantedFields(catalog: EditableCatalog, granted: readonly unknown[]): Set<string> {
    const allowed = new Set<string>();
    for (const entry of granted) {
        if (typeof entry !== 'string') continue;
        if (entry === '*') {
            catalog.fields.forEach((field) => allowed.add(field));
        } else if (entry.endsWith('.*')) {
            const prefix = entry.slice(0, -1);
            catalog.fields
                .filter((field) => field.startsWith(prefix))
                .forEach((field) => allowed.add(field));
        } else if (catalog.fields.includes(entry)) {
            allowed.add(entry);
        }
    }
    return allowed;
}

function isObjectAllowed(
    body: Record<string, unknown>,
    prefix: string,
    allowed: Set<string>,
    catalog: EditableCatalog,
): boolean {
    return Object.entries(body).every(([key, value]) => {
        // A dotted key is not a nested field and must never match a granted path.
        if (key.includes('.') || key.includes('*')) return false;
        const path = prefix ? `${prefix}.${key}` : key;

        if (value === null && catalog.nonClearable.includes(path)) return false;
        // A leaf, arrays included, is granted as a whole.
        if (catalog.fields.includes(path)) return allowed.has(path);

        const children = catalog.fields.filter((field) => field.startsWith(`${path}.`));
        if (children.length === 0) return false;
        if (isPlainObject(value) && Object.keys(value).length > 0) {
            return isObjectAllowed(value, path, allowed, catalog);
        }
        // Clearing or replacing a container needs every editable field beneath it.
        if (value !== null && !isPlainObject(value)) return false;
        if (value === null && catalog.nonClearable.some((field) => field.startsWith(`${path}.`))) {
            return false;
        }
        return children.every((child) => allowed.has(child));
    });
}

/**
 * Whether an edit grant's `fields` allow a PATCH body, as the API checks it: every field the body
 * sets or clears, nested ones by their dotted path, must be granted.
 */
export function isEditAllowed(
    resource: PortalScopeEditableResource,
    grantedFields: readonly unknown[],
    body: unknown,
): boolean {
    if (!isPlainObject(body)) return false;
    const catalog = CATALOGS[resource];
    const allowed = expandGrantedFields(catalog, grantedFields);
    if (allowed.size === 0) return false;

    const { [OBJECT_TYPE_KEY]: _objectType, ...edited } = body;
    return isObjectAllowed(edited, '', allowed, catalog);
}

/** The concrete fields an edit grant allows, for deciding which inputs to offer. */
export function getEditableFields(
    resource: PortalScopeEditableResource,
    grantedFields: readonly unknown[] | undefined,
): Set<string> {
    return grantedFields ? expandGrantedFields(CATALOGS[resource], grantedFields) : new Set();
}

/**
 * The part of a PATCH body that `editable` allows: every granted leaf the body sets, at its path,
 * and nothing else. Arrays are leaves, as the API treats them. `'any'` keeps the body whole.
 */
export function pickEditableFields<T extends Record<string, unknown>>(
    body: T,
    editable: ReadonlySet<string> | 'any',
): Partial<T> {
    if (editable === 'any') return body;
    return pickAllowed(body, '', editable);
}

function pickAllowed<T extends Record<string, unknown>>(
    value: T,
    prefix: string,
    editable: ReadonlySet<string>,
): Partial<T> {
    const picked: Partial<T> = {};
    for (const [key, child] of Object.entries(value)) {
        const path = prefix ? `${prefix}.${key}` : key;
        if (isPlainObject(child)) {
            const nested = pickAllowed(child, path, editable);
            if (Object.keys(nested).length > 0) Reflect.set(picked, key, nested);
        } else if (editable.has(path)) {
            Reflect.set(picked, key, child);
        }
    }
    return picked;
}

/**
 * Whether a form control for `path` can be offered: the catalogue field itself, or every one under
 * it, is editable.
 */
export function isEditableField(
    resource: PortalScopeEditableResource,
    editable: ReadonlySet<string> | 'any',
    path: string,
): boolean {
    if (editable === 'any') return true;
    const covered = CATALOGS[resource].fields.filter(
        (field) => field === path || field.startsWith(`${path}.`),
    );
    return covered.length > 0 && covered.every((field) => editable.has(field));
}
