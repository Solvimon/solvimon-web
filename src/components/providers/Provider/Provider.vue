<script setup lang="ts">
import { computed } from 'vue';
import { BrandProvider, IconSpriteProvider } from '@solvimon/solvimon-ui';
import type { ProviderProps, ProviderSlots } from './Provider.types';
import CssOverridesProvider from '@/components/providers/CssOverridesProvider/CssOverridesProvider.vue';
import ActionDispatchProvider from '@/components/providers/ActionDispatchProvider/ActionDispatchProvider.vue';
import LoggerProvider from '@/components/providers/LoggerProvider/LoggerProvider.vue';
import ExperimentalFeatureProvider from '@/components/providers/ExperimentalFeatureProvider/ExperimentalFeatureProvider.vue';
import TeleportProvider from '@/components/providers/TeleportProvider/TeleportProvider.vue';
import ErrorBoundary from '@/components/providers/ErrorBoundary/ErrorBoundary.vue';
import AuthProvider from '@/components/providers/AuthProvider/AuthProvider.vue';
import ConfigProvider from '@/components/providers/ConfigProvider/ConfigProvider.vue';
import RequiredPropertiesGuard from '@/components/providers/RequiredPropertiesGuard/RequiredPropertiesGuard.vue';
import HostElementProvider from '@/components/providers/HostElementProvider/HostElementProvider.vue';
import PortalProvider from '@/components/providers/PortalProvider/PortalProvider.vue';
import PortalScopeProvider from '@/components/providers/PortalScopeProvider/PortalScopeProvider.vue';
import TranslationProvider from '@/components/providers/TranslationProvider/TranslationProvider.vue';
import { getPortalAuthentication } from '@/utils/token';

const props = defineProps<
    ProviderProps & {
        /** Required properties the entry was given no value for; nothing below renders until set. */
        missingProperties?: string[];
    }
>();
const authentication = computed(() => getPortalAuthentication(props.portalObject));
// The URLs belong in the key as much as the environment: both decide which API the tree below talks
// to, and a tree left mounted across a change would go on calling the one it started with.
const configKey = computed(() => {
    const urls = props.apiUrls ?? {};
    // Sorted, so the same URLs written in another order are the same key: a remount would sign in
    // again and throw away whatever the customer had typed.
    return `${props.environment}:${JSON.stringify(urls, Object.keys(urls).sort())}`;
});
defineSlots<ProviderSlots>();
</script>

<template>
    <HostElementProvider :custom-element-name="props.customElementName">
        <CssOverridesProvider :css-overrides="props.cssOverrides">
            <ActionDispatchProvider>
                <TeleportProvider>
                    <BrandProvider
                        :primary-color="primaryColor"
                        :secondary-color="secondaryColor"
                        :design-tokens="designTokens"
                        is-shadow-root
                    />
                    <LoggerProvider
                        :environment="environment"
                        :log-level="props.logLevel"
                        :on-log="props.onLog"
                    >
                        <ErrorBoundary>
                            <RequiredPropertiesGuard :missing="missingProperties ?? []">
                                <!-- Keyed, so that a new environment, set of service URLs or portal
                                token starts the tree below over rather than leaving it on the API
                                and session it was mounted with. -->
                                <ConfigProvider
                                    :key="configKey"
                                    :environment="environment"
                                    :api-urls="props.apiUrls"
                                    :return-url="props.returnUrl"
                                    :disable-country-lookup="props.disableCountryLookup"
                                >
                                    <ExperimentalFeatureProvider
                                        :experimental-features="experimentalFeatures"
                                    >
                                        <IconSpriteProvider>
                                            <TranslationProvider
                                                :locale="locale"
                                                :date-locale="dateLocale"
                                                :messages="messages"
                                            >
                                                <!-- Above the session, so a portal that cannot be
                                                used is refused without exchanging its token. -->
                                                <PortalProvider
                                                    :allowed-portal-types="allowedPortalTypes"
                                                    :portal-object="portalObject"
                                                >
                                                    <AuthProvider
                                                        :key="`${authentication}:${portalObject.token}`"
                                                        :token="portalObject.token"
                                                        :authentication="authentication"
                                                        :portal-token="portalToken"
                                                    >
                                                        <!-- Under the session, since reading the
                                                        portal_url's scope is an API call. -->
                                                        <PortalScopeProvider
                                                            :required-scope="props.requiredScope"
                                                        >
                                                            <slot />
                                                            <template #unavailable>
                                                                <slot name="portal-unavailable" />
                                                            </template>
                                                        </PortalScopeProvider>
                                                        <!-- The exchange found the link expired,
                                                        revoked or closed. -->
                                                        <template #ended="{ ending }">
                                                            <slot
                                                                name="portal-unavailable"
                                                                :ending="ending"
                                                            />
                                                        </template>
                                                    </AuthProvider>
                                                    <template #unavailable="{ ending }">
                                                        <slot
                                                            name="portal-unavailable"
                                                            :ending="ending"
                                                        />
                                                    </template>
                                                </PortalProvider>
                                            </TranslationProvider>
                                        </IconSpriteProvider>
                                    </ExperimentalFeatureProvider>
                                </ConfigProvider>
                            </RequiredPropertiesGuard>
                        </ErrorBoundary>
                    </LoggerProvider>
                </TeleportProvider>
            </ActionDispatchProvider>
        </CssOverridesProvider>
    </HostElementProvider>
</template>
