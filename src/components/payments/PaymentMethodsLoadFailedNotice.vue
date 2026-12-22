<script setup lang="ts">
import { ErrorNotification, useIntl } from '@solvimon/solvimon-ui';

const { $t } = useIntl();
</script>

<template>
    <ErrorNotification
        class="sv-payment-methods-failed sv-error"
        :title="
            $t({
                defaultMessage:
                    'Your saved payment methods could not be loaded. Please try again later.',
                id: 'payments.stored_methods_load_failed',
                description:
                    'Shown in place of the payment methods a customer stored before, when reading them failed',
            })
        "
    />
</template>
