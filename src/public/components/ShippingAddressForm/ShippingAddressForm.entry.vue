<script setup lang="ts">
import { computed } from 'vue';
import ShippingAddressForm from './ShippingAddressForm.vue';
import ShippingAddressFormEntryView from './ShippingAddressForm.entry.view.vue';
import type { SolvimonShippingAddressFormEntryProps } from './ShippingAddressForm.entry.types';
import { EntryProvider } from '@/components/providers';
import { getComponentName } from '@/utils/component';
import { EDIT_SHIPPING_ADDRESS_SCOPE_CHECK } from '@/scopes/portalScopeChecks';
import type { PortalScopeCheck } from '@/scopes/portalScope.types';

const componentName = getComponentName('shipping-address-form');

const props = defineProps<SolvimonShippingAddressFormEntryProps>();

/**
 * The form starts on the customer's details, and renders nothing without them. The address to edit
 * is looked up in the list.
 */
const requiredScope = computed<PortalScopeCheck>(() => ({
    all: [
        { action: 'customer.view' },
        ...(props.configuration?.shippingAddressId
            ? [{ action: 'shipping_address.view_list' } as const, EDIT_SHIPPING_ADDRESS_SCOPE_CHECK]
            : [{ action: 'shipping_address.create' } as const]),
    ],
}));
</script>

<template>
    <EntryProvider
        :entry="$props"
        :component-name="componentName"
        :allowed-portal-types="['CUSTOMER']"
        :required-scope="requiredScope"
    >
        <ShippingAddressFormEntryView v-bind="$props">
            <template
                #default="{
                    customer,
                    address,
                    isAddressMissing,
                    hasLoadFailed,
                    isLoading,
                    actions,
                }"
            >
                <ShippingAddressForm
                    :customer="customer"
                    :address="address"
                    :is-address-missing="isAddressMissing"
                    :has-load-failed="hasLoadFailed"
                    :is-loading="isLoading"
                    :actions="actions"
                />
            </template>
        </ShippingAddressFormEntryView>
    </EntryProvider>
</template>
