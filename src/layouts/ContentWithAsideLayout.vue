<template>
    <div class="sv-layout grid w-full grid-cols-1 gap-4">
        <div v-if="$slots['header']" class="sv-layout__header">
            <slot name="header" />
        </div>

        <!--
            The columns wrap on their own widths instead of a breakpoint: this layout renders in a
            shadow root inside whatever box the host gives it, which is often far narrower than the
            window, and a media query there would measure a width the layout does not have. Both
            columns ask for 20rem, so they sit side by side only while the row has room for both,
            and the content column takes all the space beyond that.
        -->
        <div class="sv-layout__body flex flex-wrap items-start gap-6">
            <div
                v-if="$slots.content"
                class="sv-layout__content grid min-w-0 grow-[999] basis-80 grid-cols-1 gap-4"
            >
                <slot name="content" />
            </div>

            <aside
                v-if="$slots.aside"
                class="sv-layout__aside grid min-w-0 grow basis-80 grid-cols-1 gap-6"
            >
                <slot name="aside" />
            </aside>
        </div>
    </div>
</template>
