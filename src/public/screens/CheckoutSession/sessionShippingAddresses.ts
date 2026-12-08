import type { AddressFormat } from '@/components/customer/CheckoutForm/addressFormat';
import type { CheckoutFormState } from '@/components/customer/CheckoutForm/CheckoutForm.types';
import {
    getInitialState,
    toShippingAddressDetails,
} from '@/components/customer/CheckoutForm/CheckoutForm.lib';
import { isCountryCode } from '@/utils/countryCode';
import { toAddress } from '@/utils/shippingAddress';
import type {
    CheckoutSessionNewCustomer,
    CheckoutSessionShippingAddress,
    CheckoutSessionShippingAddressPatch,
} from '@/types/checkoutSession';

/** The API stores no more per customer. */
export const MAX_SHIPPING_ADDRESSES = 5;

const countryOf = (customer: CheckoutSessionNewCustomer) => {
    const country =
        customer.type === 'ORGANIZATION'
            ? customer.organization?.registered_address?.country
            : customer.individual?.residential_address?.country;
    return country && isCountryCode(country) ? country : undefined;
};

/**
 * What the fields of a shipping address start on: the stored address, else what the customer the
 * parcel goes to already says about itself.
 */
export function toShippingFormState(
    customer: CheckoutSessionNewCustomer,
    address?: CheckoutSessionShippingAddress,
): Partial<CheckoutFormState> {
    const customerCountry = countryOf(customer);
    if (!address) {
        const name = customer.individual?.name;
        return {
            type: customer.type,
            email: customer.email,
            country: customerCountry,
            shippingCountry: customerCountry,
            // An organization is shipped to under its legal name; a person under their own.
            ...(customer.type === 'ORGANIZATION'
                ? { companyLegalName: customer.organization?.legal_name }
                : {
                      shippingFirstName: name?.first_name,
                      shippingLastName: name?.last_name,
                  }),
        };
    }

    const { recipient = {} } = address;
    const lines = toAddress(address.address);
    const stored = lines.country;
    const country = stored && isCountryCode(stored) ? stored : customerCountry;

    return {
        type: recipient.type ?? customer.type,
        email: recipient.email || customer.email,
        country,
        shippingCountry: country,
        companyLegalName: recipient.organization?.company_name,
        shippingAttentionName: recipient.organization?.attention_name ?? undefined,
        shippingFirstName: recipient.individual?.name?.first_name,
        shippingLastName: recipient.individual?.name?.last_name,
        shippingAddressLine1: lines.line1,
        shippingAddressLine2: lines.line2,
        shippingPostalCode: lines.postal_code,
        shippingCity: lines.city,
        shippingState: lines.state,
        shippingPhoneNumber: recipient.phone_number || undefined,
    };
}

/**
 * The recipient and address the fields describe; the reference is the API's to give.
 *
 * Every part goes out, empty ones included: a patch merges each field with the one the session
 * holds, so a part left off keeps its stored value. A part the buyer cleared, and one the country
 * they moved the address to does not use, would otherwise stay behind under the new address.
 */
const toPatch = (
    form: CheckoutFormState,
    format: AddressFormat | undefined,
): CheckoutSessionShippingAddressPatch => {
    const { recipient, address } = toShippingAddressDetails(form, '', format);
    const { organization, individual } = recipient;

    return {
        recipient: {
            ...recipient,
            ...(organization && {
                organization: { attention_name: '', ...organization },
            }),
            ...(individual && {
                individual: { name: { first_name: '', last_name: '', ...individual.name } },
            }),
        },
        address: {
            line1: '',
            line2: '',
            city: '',
            state: '',
            postal_code: '',
            ...address,
            country: address.country ?? '',
        },
    };
};

/**
 * What to send for one shipping address: everything for one the buyer added, the whole address
 * again for one they changed, and nothing while it stands as the session holds it. Compared in the
 * form's own terms, so an address the fields were just filled from sends nothing.
 */
export function getShippingAddressEdit(
    form: CheckoutFormState,
    format: AddressFormat | undefined,
    customer: CheckoutSessionNewCustomer,
    stored: CheckoutSessionShippingAddress | undefined,
): CheckoutSessionShippingAddressPatch | undefined {
    const patch = toPatch(form, format);
    if (!stored) return patch;

    const storedPatch = toPatch(getInitialState(toShippingFormState(customer, stored)), format);
    return JSON.stringify(patch) === JSON.stringify(storedPatch) ? undefined : patch;
}

const missingIndexes = (paths: string[], pattern: RegExp): Set<number> => {
    const indexes = new Set<number>();
    for (const path of paths) {
        const match = pattern.exec(path);
        if (match) indexes.add(Number(match[1]));
    }
    return indexes;
};

/** The customers `missing_fields` says still need a shipping address, by index. */
export const getMissingShippingAddresses = (paths: string[]): Set<number> =>
    missingIndexes(paths, /^checkout_session\.customers\.(\d+)\.shipping_addresses$/);

/** The subscriptions `missing_fields` says still need one of their customer's addresses chosen. */
export const getMissingShippingChoices = (paths: string[]): Set<number> =>
    missingIndexes(
        paths,
        /^checkout_session\.pricing_plan_subscriptions\.(\d+)\.shipping_address_reference$/,
    );
