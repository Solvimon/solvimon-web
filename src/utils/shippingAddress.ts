import type {
    Address,
    ShippingAddressAddress,
    ShippingAddressRecipient,
} from '@solvimon/solvimon-types';
import type { CheckoutFormState } from '@/components/customer/CheckoutForm/CheckoutForm.types';
import { isCountryCode } from '@/utils/countryCode';

/** A shipping address's lines as an `Address`, which leaves out what the API sends as null. */
export const toAddress = ({
    line1,
    line2,
    city,
    postal_code,
    state,
    country,
}: ShippingAddressAddress): Address => ({
    line1: line1 ?? undefined,
    line2: line2 ?? undefined,
    city: city ?? undefined,
    postal_code: postal_code ?? undefined,
    state: state ?? undefined,
    country,
});

/**
 * A stored shipping address as the checkout form's fields, which both the standalone shipping
 * address form and a checkout session's addresses start from.
 *
 * The recipient stands for the customer wherever it says something, and the customer fills in the
 * rest: an address stored without a recipient is still shipped to whoever the customer is. A
 * country the API holds that this build does not know is dropped in favour of the customer's,
 * rather than shown as a country the form cannot offer.
 */
export function toRecipientFormState(
    { recipient = {}, address }: { recipient?: ShippingAddressRecipient; address: Address },
    customer: Pick<CheckoutFormState, 'type' | 'email' | 'country'>,
): Partial<CheckoutFormState> {
    const country = isCountryCode(address.country) ? address.country : customer.country;

    return {
        type: recipient.type ?? customer.type,
        email: recipient.email || customer.email,
        country,
        shippingCountry: country,
        companyLegalName: recipient.organization?.company_name,
        shippingAttentionName: recipient.organization?.attention_name ?? undefined,
        shippingFirstName: recipient.individual?.name?.first_name,
        shippingLastName: recipient.individual?.name?.last_name,
        shippingAddressLine1: address.line1,
        shippingAddressLine2: address.line2,
        shippingPostalCode: address.postal_code,
        shippingCity: address.city,
        shippingState: address.state,
        shippingPhoneNumber: recipient.phone_number || undefined,
    };
}
