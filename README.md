# @solvimon/solvimon-web

Solvimon's front-end SDK. Provides framework-agnostic web components and a set of screens for building a billing self-serve experience.

## Installation

```bash
npm install @solvimon/solvimon-web
```

Vue is a peer dependency: the SDK uses the host's Vue, 3.5 or a later 3.x (`^3.5.0`), rather than
bundling its own. npm 7 or later and pnpm 8 or later install it with the SDK when the host does not
have it yet; with Yarn 1 or npm 6, install `vue@^3.5.0` yourself. A host already on a Vue outside
that range, older than 3.5 or a later major, gets a peer dependency conflict on install.

The package is published as ES modules only. Bundlers load it as is, and so does `require()` on
Node 20.19 or later. A Jest setup that does not transform ES modules needs
`@solvimon/solvimon-web` added to its `transformIgnorePatterns` exceptions.

### Supported browsers

| Browser      | Works | Looks as designed |
| ------------ | ----- | ----------------- |
| Chrome, Edge | 98    | 111               |
| Firefox      | 104   | 121               |
| Safari, iOS  | 15.4  | 16.2              |

**Works** is the floor the bundle is compiled to and the oldest browser that runs it. Below it the
SDK does not degrade gracefully — it is not a progressive enhancement layer, and a checkout that
half-renders is worse than one that does not. Keep a host page's own fallback in front of the
elements if it has to serve older browsers. Raising this floor is a breaking change, so it is
announced in the CHANGELOG like any other.

**Looks as designed** is higher because the stylesheet uses CSS a browser simply ignores when it
does not know it — `color-mix()`, `@container` and `:has()`. Between the two columns the elements
work and the flow completes; some colours fall back and a few grids stay single-column.

Two newer features are used where they exist and fall back where they do not, so neither raises
either column: constructed stylesheets (Safari 16.4) fall back to a `<style>` element per shadow
root, and `crypto.randomUUID` (secure contexts only) falls back to the SDK's own v4 generator,
which matters on a host served over plain `http`.

## Requirements

Every component requires at minimum:

| Property       | Type                 | Description                                                                     |
| -------------- | -------------------- | ------------------------------------------------------------------------------- |
| `portalObject` | `PortalUrl`          | The portal URL your server creates through the Solvimon API, passed on as it is |
| `environment`  | `"TEST"` \| `"LIVE"` | Target environment                                                              |

`portalObject` is an object, so set it as a JavaScript property rather than an HTML attribute. It
carries the portal token the element signs in with; there is no separate `token` property.

An element renders only for a published portal of the type it accepts: `checkout` takes an
`INIT_PRICING_PLAN_SUBSCRIPTION` portal, `checkout-session` a `CHECKOUT_SESSION` one (also once it
is `CLOSED`, to show how the session ended), every other element a `CUSTOMER` one. Any other type logs
`PORTAL_TYPE_NOT_ALLOWED`, dispatches a `solvimon-error` event and renders nothing. A revoked portal logs `RESOURCE_REVOKED`; the
checkout shows its "Checkout not available" notice, and the other elements say that they are no longer
available (`sv-portal-unavailable`).

A portal object whose `authentication` is `SIGNED_TOKEN` carries a handle in `token` rather than a
portal token. The API returns that handle only in the response that creates the portal URL; a later
read of the portal URL has no `token`, so keep the one from the create response and pass it on. The
element exchanges the handle for a token that lasts as long as the link, and exchanges it again when
the API rejects that token. A link that has expired, was revoked or whose checkout session has
closed logs `PORTAL_URL_EXPIRED`, `PORTAL_URL_REVOKED` or `CHECKOUT_SESSION_CLOSED` (with the
session's `status` in `context`) and shows the same notice as a revoked portal. When the API cannot
verify the link for a while, the element logs `PORTAL_TOKEN_UNAVAILABLE` and offers to try again
(`sv-portal-unverified`).

A host that already exchanged the handle itself can pass the response it got, as it is, as
`portalToken` next to `portalObject`, so the element signs in without a second exchange. The element
still needs the handle: when the API rejects the token, it exchanges the handle again. `portalToken`
is read only when the element signs in, and only for a `SIGNED_TOKEN` portal object. Set it as a
JavaScript property, like `portalObject`: it is an object so that the token never becomes an HTML
attribute, which a string property of a custom element does.

Use `SIGNED_TOKEN` portal objects on a page outside `solvimon.com`. Any other portal object signs
in through Solvimon identity, which keeps the session with a cookie on `identity.solvimon.com`. On
another site that cookie is a third-party cookie, which Safari blocks, so in Safari the session
cannot be renewed and ends, with `SESSION_EXPIRED`, once its first token expires. A handle needs no
cookie.

## Usage

The SDK ships web components (Custom Elements), and there are two ways to put one on a page.

### Register the element yourself

Call the entry's `define` function once — it registers the custom element globally and is safe to
call more than once.

```ts
import { defineSolvimonCheckout } from '@solvimon/solvimon-web/screens/checkout';

defineSolvimonCheckout();

const checkout = document.createElement('solvimon-checkout');
Object.assign(checkout, { environment: 'LIVE', portalObject });
document.querySelector('#checkout')?.append(checkout);
```

This is the lighter of the two: you download only the entries you name.

If the page already has an element called `solvimon-checkout` — two copies of the SDK, say — pass
your own tag name instead. A name another script already defined throws a `SolvimonTagConflictError`
rather than being adopted, since the element under it is not this SDK's to mount.

```ts
defineSolvimonCheckout('acme-checkout');
```

An element is registered under one name only. `define` returns the name it is registered under, and
calling it again — with or without a name — returns that first name instead of registering another.
`createSolvimonCore` mounts the element under the name you chose.

### Mount through the core

`createSolvimonCore` configures once and mounts by id. It loads each entry on demand, so you pay for what you mount, and it hands back an unmount
function.

```ts
import { createSolvimonCore } from '@solvimon/solvimon-web/core';

const solvimon = createSolvimonCore({ environment: 'TEST' });

const checkout = solvimon.createScreen('checkout', {
    container: '#checkout',
    portalObject,
    // Optional: listeners for the element's events, added before it is in the page.
    on: {
        'solvimon-payment-succeeded': (event) => console.log('paid', event.detail),
    },
});

// Later, to remove it:
checkout.unmount();
```

`createScreen` and `createComponent` return synchronously; the element is appended once its entry
has loaded. An unknown id or a container that matches nothing throws straight away. They return an
instance whose `unmount()` removes the element, or cancels the mount if the element has not loaded
yet; `const { unmount } = solvimon.createScreen(…)` works too.

The instance's `mounted` promise says how the mount ended, so a failed entry does not leave the page
blank. It never rejects: a chunk that fails to load and a throw while the element is built both come
back as `failed`.

```ts
const result = await checkout.mounted;

if (result.status === 'failed') {
    // Show your own fallback, and offer the customer another go:
    retryButton.onclick = () => result.retry();
}
```

`status` is `'attached'` once the element is in the container — which is not the same as its data
being there: for that, listen for `solvimon-ready`. It is `'cancelled'` when `unmount()` was called,
or the container left the page, before the entry loaded. A container that was never in the page
still mounts, so a host can build its subtree before attaching it.

`retry()` returns the same instance however often it is called, so a button pressed twice mounts
once. Like `createScreen` itself, it throws when the container was named by a selector that no
longer matches.

### When an element fails

An error the element cannot carry on from — an unknown `environment`, a portal object meant for
another element, or a bug in the SDK — is logged once and dispatched as a `solvimon-error` event
on the element. It is logged as `UNHANDLED_ERROR` unless it has a code of its own, such as
`PORTAL_TYPE_NOT_ALLOWED` for a portal object meant for another element. The event's `detail` holds
what that log entry does: the `error`, its `code`, the `componentName` of the element that failed and
the session `reference`. Like every event the SDK dispatches — see [Events](#events) — it bubbles and crosses the shadow root, so one
listener on a container hears every element in it, and `componentName` says which one failed:

```ts
container.addEventListener('solvimon-error', (event) => {
    const { error, code, componentName, reference } = event.detail;
});
```

Importing anything from `@solvimon/solvimon-web/core`, a type included, adds the SDK's events to
TypeScript's element and document event maps, so a listener knows its `detail` without a cast;
`SolvimonEventMap` lists them. Every event carries the `solvimon-` prefix, so none collides with
the platform's own, such as `error`, which `window.onerror` and error monitoring tools listen for,
or with another library's on the same page.

### Events

| Event                                             | Sent by                                                                                                                                                                                           | `detail`                                                      |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `solvimon-error`                                  | any element that fails                                                                                                                                                                            | `{ error, code, componentName, reference }`                   |
| `solvimon-log`                                    | any element, for each log entry                                                                                                                                                                   | the `LogEntry`, as `onLog` receives it                        |
| `solvimon-action-request`                         | any element, when the customer asks to go somewhere the host decides on                                                                                                                           | `{ action, data }`                                            |
| `solvimon-ready`                                  | the checkout, once its subscription and first price have loaded                                                                                                                                   | none                                                          |
| `solvimon-payment-succeeded`                      | the checkout, pay-invoice, and `payment-method-form` in `payment` mode                                                                                                                            | `{ componentName, subscriptionId?, invoiceId? }`              |
| `solvimon-checkout-session-completed`             | the checkout session, when it finds a session already complete rather than one paid here                                                                                                          | `{ componentName }`                                           |
| `solvimon-invoice-created`                        | subscription details, when an on-demand order creates an invoice                                                                                                                                  | `{ invoiceId, paymentStatus }`                                |
| `solvimon-payment-method-added`                   | `payment-method-form`, `payment-methods-management`, and the add-method step of an on-demand order, a top-up or an auto top-up (in subscription details, customer overview and `wallet-balances`) | `{ componentName }`                                           |
| `solvimon-shipping-address-saved`                 | `shipping-address-form`, once the address is stored                                                                                                                                               | `{ componentName, shippingAddressId }`                        |
| `solvimon-billing-information-saved`              | the billing information form, and the same form inside customer overview, once the API has the details                                                                                            | `{ componentName, customerId, changed }`                      |
| `solvimon-subscription-changed`                   | subscription management, once the API has confirmed the change                                                                                                                                    | `{ componentName, subscriptionId, change }`                   |
| `solvimon-payment-acceptor-changed`               | customer payment acceptors, subscription payment acceptors when adding an acceptor, and the same blocks inside existing screens                                                                   | `{ componentName, operation, customerId, paymentAcceptorId }` |
| `solvimon-subscription-payment-acceptors-changed` | subscription payment acceptors and the block in subscription details                                                                                                                              | `{ componentName, subscriptionId, assignment }`               |

`componentName` is the tag name of the element the event came from. A nested element's event reaches
a listener as if the outer element sent it, so `detail.componentName` is the way to tell them apart.

Add listeners before the element is in the page — on the element before it is appended, on a
container or `document`, or through the core's `on` option — or an event dispatched as the element
starts can be missed. A checkout that comes back from a 3-D Secure or bank redirect, for one, may
send `solvimon-payment-succeeded` soon after it loads.

Both write events are sent when the **API has confirmed** the change, not when the form has sent it,
so a host that reloads its own copy on them reads what was stored.

`solvimon-billing-information-saved` carries `changed`: a submit of a form the customer did not
touch stores nothing and reports `changed: false`. Refresh on `changed === true` — refreshing on
every submit is as wrong as never hearing about a real write. A submit the form itself refuses
sends no event at all, since nothing was written.

`solvimon-subscription-changed` carries `change`: `plan` where the subscription moved to another
plan in its group, `pricings` where a new schedule of pricings started on it, and `payment-method`
where another method was linked to it. A change charged to another method links it first, so one
flow can send `payment-method` and then `plan` or `pricings` — and sends the first even if the
second fails, because that method is linked either way.

`solvimon-ready` is sent whether the customer can pay yet, has paid already or has nothing to pay
with, and not again when the price or the payment form reloads.

`solvimon-invoice-created` is sent whether or not the order's payment went through, so
`paymentStatus` says which: `PAID` and `OVERPAID` are settled, `UNPAID`, `PARTIALLY_PAID` and a
missing status are an invoice still to be paid. A failed order is logged instead, as
`ON_DEMAND_CHARGE_REFUSED`, or `ON_DEMAND_CHARGE_FAILED` when its outcome is unknown.

`solvimon-payment-succeeded` and `solvimon-checkout-session-completed` are the cancelable events.
After a paid checkout the customer is sent to the success URL set in Solvimon Desk; a host that
takes over from there cancels the event:

```ts
checkout.addEventListener('solvimon-payment-succeeded', (event) => {
    event.preventDefault();
    router.push(`/welcome?subscription=${event.detail.subscriptionId}`);
});
```

A checkout session redirects to its success URL on every path that reaches a completed session: the
first read, a save that answers completed, and the polling after a payment. Which event it sends
says what happened — `solvimon-payment-succeeded` for a payment made here, and
`solvimon-checkout-session-completed` for a session that was already complete when the page saw it,
such as a link opened twice. Cancel both to keep the customer on the page in either case.

A failure the element handles — a refused payment, a subscription the checkout cannot load, a date
it can only format in the browser's own time zone — reaches `onLog` and the `solvimon-log` event under its
own code, and is never reported again as `UNHANDLED_ERROR` or a `solvimon-error` event.
An element missing `environment`, `portalObject` or the id in its `configuration` renders
nothing until they are set, and logs `MISSING_REQUIRED_PROPERTIES` if they are still missing just
after it mounts.

### Two SDK bundles on one page

Each element registers a custom element named `solvimon-<id>`. A tag can only be defined once, so a
page carrying two SDK bundles — two versions, or a host embedding a page that already embeds the
SDK — has the second one find the first one's tags taken.

The second bundle refuses to mount rather than render the first one's element, and reports a
`SolvimonTagConflictError` through the mount result:

```ts
const checkout = solvimon.createScreen('checkout', { container: '#checkout', portalObject });

const result = await checkout.mounted;
if (result.status === 'failed' && result.error instanceof SolvimonTagConflictError) {
    // Another script owns result.error.tagName on this page.
}
```

Give a bundle tags of its own with `tagPrefix`, and the two coexist:

```ts
const solvimon = createSolvimonCore({ environment: 'TEST', tagPrefix: 'acme' });
// Its elements register as <acme-checkout>, <acme-invoices-list>, and so on.
```

`acme` and `acme-` mean the same thing. The prefix applies to every element that core mounts, and
nothing else about them changes.

### Routing SDK traffic yourself

Every element calls the Solvimon services its `environment` names. A host that routes that traffic
itself — through a proxy of its own, or to its own environment — can set the base URL per service,
for one element at a time:

```ts
solvimon.createScreen('checkout', {
    container: '#checkout',
    portalObject,
    apiUrls: { transaction: 'https://solvimon-proxy.example.com/v1' },
});
```

A service left out keeps the URL its environment names, so the example above still reaches Solvimon
for everything but the transaction service. Each URL must be absolute and `http(s)`; anything else is
refused where the cause is still visible, rather than resolved against the host page and sent a
customer's bearer token.

The setting belongs to the element, not the page: two elements may call different services, and
neither needs `window.fetch` replaced. Elements that share a portal token but not their service URLs
keep their sessions apart, since an access token one service issued is not another's to accept.

### Bundling the SDK

`vue` is a peer dependency, so your bundler builds it along with your app. Vue's bundler build
reads three compile-time flags, and nothing defines them unless you use `@vitejs/plugin-vue` —
which you have no reason to add if you are only mounting the SDK's elements. Left undefined, the
page throws `__VUE_PROD_DEVTOOLS__ is not defined` and the element renders nothing.

Define them wherever you configure your bundler. In Vite:

```ts
export default defineConfig({
    define: {
        __VUE_OPTIONS_API__: 'true',
        __VUE_PROD_DEVTOOLS__: 'false',
        __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false',
    },
});
```

`__VUE_OPTIONS_API__: 'true'` is Vue's own default and the safe value. `'false'` drops a few
kilobytes of Vue, and breaks at runtime — in your production build only — if anything you bundle
still uses the Options API. Set it once you know nothing does.

### Server-side rendering (SSR / isomorphic)

Importing an entry on the server is safe — the module has no top-level browser access. It is
`define()` that needs a browser, because `customElements` does not exist in Node, so call it from a
client-only lifecycle hook:

```tsx
import { useEffect, useRef } from 'react';
import type { CheckoutPagePortalUrl } from '@solvimon/solvimon-web/core';
// Importing at the top level is fine; only the call below has to wait for the browser.
import { defineSolvimonCheckout } from '@solvimon/solvimon-web/screens/checkout';

export default function Page({ portalObject }: { portalObject: CheckoutPagePortalUrl }) {
    const checkout = useRef<HTMLElement>(null);

    useEffect(() => {
        // Throws if another script on the page already defined `solvimon-checkout`; pass a tag of
        // your own, as above, where the page has to carry two SDK bundles.
        defineSolvimonCheckout();
    }, []);

    // An object has to reach the element as a property, which JSX attributes do not do everywhere.
    useEffect(() => {
        if (checkout.current) Object.assign(checkout.current, { portalObject });
    }, [portalObject]);

    return <solvimon-checkout ref={checkout} environment="LIVE" />;
}
```

A lazy `import()` inside the hook also works, and is worth keeping if you want the entry out of your
server bundle for size reasons rather than correctness ones.

### Changing properties after mount

An element follows the properties you change after it has mounted:

- A `portalObject` with another token, or another `environment`, starts the element over: it signs
  in again and reloads everything.
- An id in `configuration` — `invoiceId` or `subscriptionId` — loads the new invoice or
  subscription. Whatever the customer had open for the old one is closed.
- `experimentalFeatures`, `branding` and `cssOverrides` apply in place.
- A new `locale` loads its translations and renders the element again from the start, so anything
  the customer had typed is lost. Set it before the element mounts where you can.

The checkout reads `email`, `countryCode` and `enabledPricingIds` from its `configuration` when it
loads, as the values its form starts with, and applies `couponCode` once the subscription is in. Its
`managementUrl` applies in place, rebuilding the express button; see
[The origin a payment form runs on](#the-origin-a-payment-form-runs-on).

A few more are read once, when the element loads, and a later change does not reach it; to change
one, mount a new element:

- the payment method form's `configuration.countryCode` and `configuration.invoiceId`, which it
  sets up the payment methods it offers with;
- the subscription management screen's `configuration.currentPricingId`, which picks the pricing
  it opens on.

The supported locales are `en-US`, `en-GB`, `nl-NL`, `de-DE`, `it-IT`, `fr-FR`, `es-ES` and `ca-ES`. Any other — `nl` or
`en-AU`, say — renders in `en-US` and logs `UNSUPPORTED_LOCALE`.

### Navigation requests

The SDK does not navigate for you. Where a customer asks to go somewhere — open an invoice, manage a
subscription — the element dispatches a `solvimon-action-request` event, and your page decides what that
means. The event bubbles and crosses the shadow root, so one listener on a container catches every
element in it:

```ts
container.addEventListener('solvimon-action-request', ({ detail }) => {
    if (detail.action === 'view-invoice') {
        router.push(`/invoices/${detail.data.invoiceId}`);
    }
});
```

`detail.action` is one of `view-invoice`, `pay-invoice`, `view-subscription-details`,
`view-all-subscriptions`, `manage-subscription`, `edit-billing-information`,
`view-all-payment-methods`, `add-payment-method` and `view-customer-overview`. None of them
does anything unless you handle it.

An action you have nowhere to send is better hidden than left doing nothing. `invoices-list` takes
`configuration.showPayButton` and `configuration.showViewButton`, and `customer-overview` takes the
same two under `configuration.invoices` for the list it embeds:

```ts
solvimon.createScreen('customer-overview', {
    container: '#account',
    portalObject,
    configuration: { invoices: { showPayButton: false, showViewButton: false } },
});
```

The one action with something behind it is `view-customer-overview`, sent by the Done button once a
subscription change is confirmed. Leave it unhandled and the screen simply returns to the
subscription as the change left it, so the button still does something for a host with no overview
to go to.

## What the SDK does to your page

An element is a guest on your page. Everything it does beyond its own container is listed here, and
each of these is yours to control.

### Query parameters it reads

| Parameter                                                                                                         | Read by          | When                                                                                                                                                                                                |
| ----------------------------------------------------------------------------------------------------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `coupon_code`                                                                                                     | the checkout     | on load, as the default for `configuration.couponCode`. Set that option and the address is not consulted.                                                                                           |
| `payment_acceptor_id`                                                                                             | any payment form | on return from a gateway redirect. The SDK puts it on the return URL itself, and a form only acts on a return naming **its own** acceptor.                                                          |
| `solvimon_intent`                                                                                                 | any payment form | on return from a gateway redirect. The SDK puts it on the return URL itself: `AUTHORIZE` for a payment, `TOKENIZE` for storing a method, so an element only acts on a return sent for what it does. |
| `redirectResult`                                                                                                  | an Adyen form    | on return from a gateway redirect.                                                                                                                                                                  |
| `redirect_status`, `payment_intent`, `payment_intent_client_secret`, `setup_intent`, `setup_intent_client_secret` | a Stripe form    | on return from a gateway redirect.                                                                                                                                                                  |

### What it writes

Once a redirect return has been read, the SDK takes those parameters off the address with
`history.replaceState`, so a reload or a shared link cannot hand the same result to a gateway
twice. Nothing is ever pushed onto the history.

It navigates away in three places, and each is yours to stop:

- after a payment, to the success URL — cancel `solvimon-payment-succeeded`;
- on a checkout session that is already complete when the page opens or when a save says so —
  cancel `solvimon-checkout-session-completed`;
- when the customer presses Cancel on a checkout, which follows the cancel URL set in Solvimon
  Desk. That one is an ordinary link, so leave it out of the session or the checkout if you would
  rather the customer stayed.

### Where the customer comes back to

A gateway that takes the customer away returns them to the page the element is on. Point them
somewhere of your own with `returnUrl`:

```ts
createSolvimonCore({ environment: 'LIVE', returnUrl: 'https://shop.example/checkout/done' });
```

The SDK appends `payment_acceptor_id` and `solvimon_intent` to whatever you give, which is what
lets embeds on one page tell their own return from the other's: the acceptor that was used, and
whether the customer was sent away to pay or to store a method. So a checkout and a customer
overview on one page can share an acceptor — the return names which of them it belongs to.

Two embeds doing the **same** thing with the same acceptor — two checkouts, or a checkout beside a
pay-invoice — still cannot be told apart, and would both read the same return. Give those their own
acceptor if both can be used at once.

### Hosts it contacts

Only Solvimon's own services (see [Routing SDK traffic yourself](#routing-sdk-traffic-yourself))
and the payment gateway's SDK for the methods you accept. Nobody else. The SDK also reports its own
failures to Solvimon, on the same API host — see
[What the SDK reports to Solvimon](#what-the-sdk-reports-to-solvimon).

### What the SDK reports to Solvimon

When an element hits an error or a warning, it sends Solvimon a short report about it, so a failure
in your page is visible to us and not only in your own logs. It is on by default, and
`telemetry: false` switches it off completely:

```ts
createSolvimonCore({ environment: 'LIVE', telemetry: false });
```

```html
<solvimon-checkout telemetry="false"></solvimon-checkout>
```

The SDK does **not** load an error-tracking SDK of its own: nothing is added to `window`, nothing
hooks your error handlers, and there is no second reporter competing with yours. A report is a
`POST` to `/v1/portal/telemetry/solvimon-web` on the Solvimon API host for the element's
`environment` — the one already in your `connect-src` — sent with `fetch` and `keepalive`, without
credentials and without your customer's session. Reports are batched for a second, sent again when
the page is hidden, and dropped silently if the call fails. An element reports each code once per
level, and at most twenty times per page.

**What a report carries**

|                |                                                                                                                                                         |
| :------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------ |
| the failure    | its code and message, the element it came from, the SDK version and the environment                                                                     |
| where to look  | the session reference the error card shows your customer, and the `X-Request-Id` of the failed API call                                                 |
| what led to it | the last thirty entries the SDK logged before it, at any level — API calls with their method, path and status, and the warnings and steps along the way |
| the browser    | the user agent string                                                                                                                                   |

**What it does not carry.** No field values your customer typed, no tokens, no portal handles and
no URLs with a query string. Email addresses, tokens and long identifiers are stripped from every
message, stack and context value before it is sent, and again when it arrives. Nothing is stored on your customer's device
for it: the trail lives in memory and the session reference is the one the SDK already keeps.

Reporting always goes to Solvimon's own host for the environment, which is the one place that can
forward it — [routing SDK traffic yourself](#routing-sdk-traffic-yourself) does not move it, and
`telemetry: false` is how you stop it.

### The origin a payment form runs on

The SDK itself has no opinion about where it runs: it resolves Solvimon's own hosts from
`environment`, and everything else from `window.location`. The payment providers do have one. Each
of them decides whether to work on a page by the page's **origin**, so every origin an element is
mounted on has to be registered with them — and that is as true of a portal on a domain of your
own as it is of a product page on your shop.

Register each origin exactly as the browser reports it, scheme included (`https://billing.acme.com`,
not `billing.acme.com`), and remember that `www.` and the bare domain are two origins. Only `https`
works: on `http` the card fields never configure and Apple Pay never appears, whatever is
registered.

| Where                                                                      | What to add                                                                                                  | What happens otherwise                                                                                                                                       |
| :------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Adyen — the client key's **allowed origins**, in Customer Area             | Every origin a form is mounted on. Wildcards work for one level: `https://*.acme.com` covers the subdomains. | The drop-in mounts but its card fields stay empty. Adyen reports nothing; see [Tracing a failure a customer reports](#tracing-a-failure-a-customer-reports). |
| Apple — **Apple Pay domain registration**, through Adyen or Apple          | Every domain, one by one. Wildcards are not accepted.                                                        | The button shows and then fails when the customer taps it, logged as `APPLE_PAY_ERROR`.                                                                      |
| Your server — `/.well-known/apple-developer-merchantid-domain-association` | The file Apple gives you, per domain, byte for byte, as `text/plain`, with no redirect in front of it.       | Same: registration is only complete once Apple can fetch that file from that domain.                                                                         |
| Stripe — **`payment_method_domains`**, in the Dashboard or over the API    | Every domain on which a wallet is to be offered.                                                             | Apple Pay and Google Pay are left out of the Payment Element; the other methods are unaffected.                                                              |

Apple Pay's two absences are told apart in the log: a buyer whose device simply has no Apple Pay is
`APPLE_PAY_UNAVAILABLE`, a warning, while a page that is not on `https` and a domain Apple refused
at merchant validation are both `APPLE_PAY_ERROR`.

A subscription bought with Apple Pay is listed in the buyer's Wallet with a link to manage it, which
Apple asks the checkout for on every recurring payment. It defaults to the origin of the page the
element is on — your own site, or your portal's domain. Point it at the page that actually manages a
subscription with the checkout's `configuration.managementUrl`:

```js
checkout.configuration = { managementUrl: 'https://acme.com/account/billing' };
```

### Content Security Policy

The SDK is served from wherever you serve your own bundle, so it needs nothing of its own in
`script-src` — but it builds each element's stylesheet at runtime and puts it into the element's
shadow root, which needs `style-src 'unsafe-inline'`. The rest is the gateways':

```
script-src  'self' https://js.stripe.com
style-src   'self' 'unsafe-inline'
connect-src 'self' https://api.solvimon.com https://identity.solvimon.com
            https://checkoutshopper-live.adyen.com https://checkoutshopper-live.cdn.adyen.com
            https://api.stripe.com
img-src     'self' data: https://checkoutshopper-live.cdn.adyen.com
frame-src   'self' blob: https://checkoutshopper-live.adyen.com https://js.stripe.com
```

Take out what you do not use: `js.stripe.com` and `api.stripe.com` only with Stripe, the Adyen
hosts only with Adyen. `blob:` in `frame-src` is the Stripe form, which runs in a frame of its
own. On `TEST`, read
`checkoutshopper-test` for `checkoutshopper-live` and `test.api.solvimon.com` for
`api.solvimon.com`; with your own routing (see
[Routing SDK traffic yourself](#routing-sdk-traffic-yourself)), read your hosts for Solvimon's.
An Adyen account in another region serves from that region's host —
`checkoutshopper-live-us.adyen.com` and so on.

## CSS overrides

Solvimon components render inside shadow DOM, so CSS from the host page cannot style them directly. Pass `cssOverrides` to `createSolvimonCore` to inject customer CSS into each SDK shadow root.

```ts
import { createSolvimonCore } from '@solvimon/solvimon-web/core';

const solvimon = createSolvimonCore({
    environment: 'TEST',
    cssOverrides: `
        .sv-root {
            font-family: Inter, sans-serif;
        }

        .sv-checkout__submit {
            border-radius: 24px !important;
        }
    `,
});
```

Use the public `sv-*` classes as styling hooks. Do not rely on internal Tailwind utility classes, because those can change.

`@import` rules are removed from the overrides: a browser applies them in some cases and not in
others, so load fonts and other stylesheets from your own page instead.

`cssOverrides` is also a property on every element, for a page that registers the elements itself.

For more details, see [`@solvimon/solvimon-web/core`](./src/public/core/README.md).

## Available components

### Screens

Full-page experiences.

| Export path                                                 | Custom element                          |
| ----------------------------------------------------------- | --------------------------------------- |
| `@solvimon/solvimon-web/screens/checkout`                   | `<solvimon-checkout>`                   |
| `@solvimon/solvimon-web/screens/checkout-session`           | `<solvimon-checkout-session>`           |
| `@solvimon/solvimon-web/screens/customer-overview`          | `<solvimon-customer-overview>`          |
| `@solvimon/solvimon-web/screens/pay-invoice`                | `<solvimon-pay-invoice>`                |
| `@solvimon/solvimon-web/screens/payment-methods-management` | `<solvimon-payment-methods-management>` |
| `@solvimon/solvimon-web/screens/subscription-details`       | `<solvimon-subscription-details>`       |
| `@solvimon/solvimon-web/screens/subscription-management`    | `<solvimon-subscription-management>`    |

### Components

Embeddable building blocks.

| Export path                                                        | Custom element                              |
| ------------------------------------------------------------------ | ------------------------------------------- |
| `@solvimon/solvimon-web/components/billing-information`            | `<solvimon-billing-information>`            |
| `@solvimon/solvimon-web/components/billing-information-form`       | `<solvimon-billing-information-form>`       |
| `@solvimon/solvimon-web/components/customer-payment-methods`       | `<solvimon-customer-payment-methods>`       |
| `@solvimon/solvimon-web/components/customer-payment-acceptors`     | `<solvimon-customer-payment-acceptors>`     |
| `@solvimon/solvimon-web/components/invoice`                        | `<solvimon-invoice>`                        |
| `@solvimon/solvimon-web/components/invoice-details`                | `<solvimon-invoice-details>`                |
| `@solvimon/solvimon-web/components/invoice-header`                 | `<solvimon-invoice-header>`                 |
| `@solvimon/solvimon-web/components/invoices-list`                  | `<solvimon-invoices-list>`                  |
| `@solvimon/solvimon-web/components/payment-history`                | `<solvimon-payment-history>`                |
| `@solvimon/solvimon-web/components/payment-method-form`            | `<solvimon-payment-method-form>`            |
| `@solvimon/solvimon-web/components/shipping-address-form`          | `<solvimon-shipping-address-form>`          |
| `@solvimon/solvimon-web/components/subscription-schedules`         | `<solvimon-subscription-schedules>`         |
| `@solvimon/solvimon-web/components/subscription-payment-acceptors` | `<solvimon-subscription-payment-acceptors>` |
| `@solvimon/solvimon-web/components/subscriptions-list`             | `<solvimon-subscriptions-list>`             |
| `@solvimon/solvimon-web/components/wallet-balances`                | `<solvimon-wallet-balances>`                |

### Self-billing payment acceptors

Use a `CUSTOMER` portal object. `customer-payment-acceptors` shows and manages the payment
acceptors of a customer with the `SELF_BILLING` role. `subscription-payment-acceptors` takes
`configuration.subscriptionId` and shows the assignment for a self-billing subscription belonging
to that customer. Mutation controls require the customer's self-billing role.

Both components accept `configuration.maxItems` (three by default, minimum one) and
`configuration.management` (`'inline'` by default or `'read-only'`). `customer-overview` and
`subscription-details` accept those same options under `configuration.paymentAcceptors`. Set it
to `false` to hide the embedded block and skip its reads.

```ts
const mount = solvimon.createComponent('subscription-payment-acceptors', {
    container: '#payout-destinations',
    portalObject,
    configuration: { subscriptionId, maxItems: 5 },
    on: {
        'solvimon-subscription-payment-acceptors-changed': ({ detail }) => {
            updateSubscriptionSummary(detail.subscriptionId, detail.assignment);
        },
    },
});
```

An assignment with `{ mode: 'all-active' }` includes active acceptors added later. With
`{ mode: 'selected', paymentAcceptorIds }`, at least one ID is required and the set is fixed.
The acceptor change event uses `operation: 'created' | 'updated' | 'archived'`. The UI calls
archiving **Delete**. Each event is sent once the relevant write is confirmed. Creating an
acceptor while choosing an assignment is a separate write and can succeed even if the customer
cancels the assignment. Result events carry IDs and omit bank details.

Style the block with `.sv-payment-acceptors` and its `__description`, `__manage`, `__list`,
`__add`, `__empty`, `__error`, and `__retry` hooks. Row and overflow hooks are
`.sv-payment-acceptor-list__item` and `.sv-payment-acceptor-list__more`.

## Supported Adyen payment methods

### Cards

- American Express
- Bancontact
- Carnet
- Cartes Bancaires
- China UnionPay
- Dankort
- Diners Club
- Discover
- EFTPOS
- Elo
- Girocard
- Hipercard
- JCB
- Maestro
- Mastercard
- NYCE
- Pulse
- Star
- UnionPay
- V Pay
- Visa

### Digital wallets

- Amazon Pay
- Apple Pay
- Bancontact Mobile
- Cash App Pay
- DANA
- GCash
- Google Pay
- GoPay
- KakaoPay
- MOMO
- PayPal
- TWINT

### Direct debit

- ACH (US)
- Bacs Direct Debit (UK)
- SEPA Direct Debit
- Pay by Bank (US)

### Online banking

- EPS
- iDEAL
- Pay by Bank
- Trustly

### Buy now, pay later

- Klarna
- Zip

## Release pipeline

Releases are published to [npm](https://www.npmjs.com/package/@solvimon/solvimon-web)
automatically via GitHub Actions. See the
[publishing documentation](./docs/development/publish.md) for the release flow.

Want to contribute? Check the [developer documentation](./docs/development/readme.md).

## Tracing a failure a customer reports

Every log entry carries a `reference` — a short identifier such as `SV-7F3K2A9Q` that is the same
for every entry from one customer's visit. It survives the 3DS redirect and a reload, and names no
customer and no account. When a payment fails, the SDK shows that same reference on the error card
and invites the customer to quote it, so a message saying "it failed, reference SV-7F3K2A9Q" leads
straight to everything that session logged.

Forward it as a searchable tag, and report the thrown value as an exception only when it is one —
anything else arrives in Sentry as "Object captured as exception", with no title and no stack:

```js
onLog: (entry) => {
    Sentry.withScope((scope) => {
        scope.setTag('solvimon.reference', entry.reference);
        scope.setTag('solvimon.code', entry.code);
        scope.setContext('solvimon', entry.context);
        if (entry.fingerprint) scope.setFingerprint(entry.fingerprint);

        if (entry.error instanceof Error) {
            Sentry.captureException(entry.error);
        } else {
            if (entry.error) scope.setContext('solvimon.error', entry.errorSerialized ?? {});
            Sentry.captureMessage(`${entry.code}: ${entry.message}`, entry.level);
        }
    });
};
```

Failed payments are logged with the gateway, the payment acceptor, the payment method type and —
where the failure came back from the Solvimon API — the `requestId` from its `X-Request-Id`
response header, which is what joins the entry to its server-side logs.

A failed API call rejects with an `ApiError` carrying `statusCode`, `requestId` and, for an input
error, the `field` it belongs to. Every failed request also emits one `REQUEST_FAILED` entry, at
`error` — or at `warn` where the SDK expects that status and handles it, as the token refresh does
with a 401. Alert on the codes the callers emit, such as `SESSION_EXPIRED`, rather than on
`REQUEST_FAILED`, which reports the transport and not what it meant. A request the API rejects with
a 401 is first retried once with a renewed access token, and only reported when that fails too.

<!-- log-codes:start — DO NOT EDIT: auto-generated by `npm run logs:list` -->

## Error logging

The SDK emits structured log entries via the [`onLog`](#error-logging) callback. Subscribe to receive all log events and filter by `code` for programmatic handling.

### Error codes

| Code                                         | Description                                                       |
| :------------------------------------------- | :---------------------------------------------------------------- |
| `ADYEN_PAYMENT_FAILED`                       | Adyen reported the payment as failed                              |
| `ADYEN_SUBMIT_FAILED`                        | Failed to submit Adyen drop-in                                    |
| `APPLE_PAY_AUTHORIZATION_FAILED`             | Payment authorization failed                                      |
| `APPLE_PAY_ERROR`                            | Apple Pay error                                                   |
| `AUTO_TOP_UP_CANCELLATION_FAILED`            | Failed to turn off a wallet                                       |
| `AUTO_TOP_UP_SAVE_FAILED`                    | Failed to save the automatic top-up rule                          |
| `CHECKOUT_SESSION_LOAD_FAILED`               | Failed to load the checkout session                               |
| `CHECKOUT_SESSION_UPDATE_FAILED`             | Failed to save the checkout session                               |
| `COLLECTION_LOAD_FAILED`                     | Failed to load a list                                             |
| `ENTRY_LOAD_FAILED`                          | Failed to load the entry for a screen or component                |
| `INITIAL_DATA_LOAD_FAILED`                   | Failed to load initial data                                       |
| `INTEGRATION_ERROR`                          | Unhandled error in payment submission flow                        |
| `INVALID_COUNTRY_CODE`                       | invalid country code provided:…                                   |
| `INVALID_EMAIL`                              | invalid email provided                                            |
| `INVALID_REDIRECT_RESULT`                    | Redirect result is set but payment acceptor id is missing         |
| `INVALID_TOKEN`                              | Failed to fetch access token                                      |
| `INVOICE_PREVIEW_FAILED`                     | Failed to load the invoice preview                                |
| `NO_PAYMENT_METHODS_AVAILABLE`               | No payment method can be offered to the customer                  |
| `ON_DEMAND_CHARGE_FAILED`                    | Failed to charge the on-demand order                              |
| `ON_DEMAND_ITEMS_LOAD_FAILED`                | Failed to load the on-demand items of the subscription            |
| `PAYMENT_ACCEPTORS_LOAD_FAILED`              | Failed to load the payment acceptors                              |
| `PAYMENT_ACCEPTOR_DELETE_FAILED`             | Failed to delete the payment acceptor                             |
| `PAYMENT_ACCEPTOR_MISSING`                   | Additional details arrived without a payment acceptor id          |
| `PAYMENT_ACCEPTOR_SAVE_FAILED`               | Failed to save the payment acceptor                               |
| `PAYMENT_AUTHORIZATION_FAILED`               | Failed payment authorization for payment acceptor with id…        |
| `PAYMENT_DETAILS_CALL_FAILED`                | Failed fetching payment details                                   |
| `PAYMENT_DETAILS_REJECTED`                   | Payment details returned a failed payment                         |
| `PAYMENT_INTEGRATION_INITIALIZATION_FAILED`  | Failed to mount Adyen web drop-in                                 |
| `PAYMENT_METHODS_LOAD_FAILED`                | Failed to load the stored payment methods                         |
| `PAYMENT_METHOD_OPTIONS_LOAD_FAILED`         | Failed to load the payment methods that can be offered            |
| `PORTAL_TOKEN_UNAVAILABLE`                   | Could not exchange the portal link handle for a token             |
| `PORTAL_TYPE_NOT_ALLOWED`                    | This element does not accept a portal object of type…             |
| `PORTAL_URL_EXPIRED`                         | The portal link has expired                                       |
| `PORTAL_URL_REVOKED`                         | The portal link is revoked                                        |
| `PRICING_PLAN_GROUP_LOAD_FAILED`             | Failed to load the pricing plan group of the subscription         |
| `PROMOTION_CODE_APPLY_FAILED`                | Failed to apply promotion code                                    |
| `PROMOTION_CODE_REMOVE_FAILED`               | Failed to remove promotion code                                   |
| `REQUEST_FAILED`                             | Request did not reach the API                                     |
| `REQUEST_PARSE_FAILED`                       | Failed to parse JSON response                                     |
| `RESOURCE_REVOKED`                           | The portal object is not published                                |
| `SESSION_EXPIRED`                            | Stopped refreshing the access token after repeated 401 responses  |
| `SHIPPED_SUBSCRIPTIONS_LOAD_FAILED`          | Failed to find out whether the customer has shipped subscriptions |
| `SHIPPING_ADDRESSES_LOAD_FAILED`             | Failed to load the shipping addresses                             |
| `SHIPPING_ADDRESS_DELETE_FAILED`             | Failed to delete the shipping address                             |
| `SHIPPING_ADDRESS_SAVE_FAILED`               | Failed to save the shipping address                               |
| `STRIPE_ACTION_FAILED`                       | Missing client_secret in Stripe ACTION_REQUIRED response          |
| `STRIPE_CONFIRMATION_TOKEN_FAILED`           | Stripe submission failed                                          |
| `STRIPE_REDIRECT_RETURN_FAILED`              | Could not retrieve the payment the Stripe redirect returned from  |
| `STRIPE_SUBMIT_FAILED`                       | Unexpected error during Stripe submission                         |
| `SUBSCRIPTION_CANCELLATION_FAILED`           | Failed to change the cancellation state of a subscription         |
| `SUBSCRIPTION_LOAD_FAILED`                   | Failed to load the subscription the checkout prices               |
| `SUBSCRIPTION_PAYMENT_ACCEPTORS_SAVE_FAILED` | Failed to save the payment acceptors of the subscription          |
| `SUBSCRIPTION_PAYMENT_METHOD_UPDATE_FAILED`  | Failed to link the payment method to the subscription             |
| `SUBSCRIPTION_PLAN_CHANGE_FAILED`            | Failed to move the subscription to another plan in its group      |
| `SUBSCRIPTION_UPDATE_FAILED`                 | Failed to start a new pricing plan schedule                       |
| `TOKENIZATION_FAILED`                        | Missing customer id for payment acceptor with id…                 |
| `TOP_UP_FAILED`                              | Failed to charge the wallet top-up                                |
| `UNHANDLED_ERROR`                            | An error that reached the SDK with no more specific code          |

### Warning codes

| Code                                       | Description                                                                                                  |
| :----------------------------------------- | :----------------------------------------------------------------------------------------------------------- |
| `ACTIVE_SCHEDULE_NOT_FOUND`                | No schedule is currently being billed                                                                        |
| `ADYEN_INVALID_CONFIGURATION`              | No environment set for adyen advanced flow, defaulted to live                                                |
| `APPLE_PAY_FORM_INCOMPLETE`                | Apple Pay authorization stopped: the checkout form is incomplete                                             |
| `APPLE_PAY_UNAVAILABLE`                    | Apple Pay is not available on this device                                                                    |
| `CHECKOUT_FORM_STATE_NOT_SAVED`            | Could not keep the checkout form for a redirect return                                                       |
| `CHECKOUT_SESSION_CLOSED`                  | The checkout session of the portal link is closed                                                            |
| `CHECKOUT_SESSION_COMPLETION_CHECK_FAILED` | Failed to read the checkout session while waiting for it to complete                                         |
| `CHECKOUT_SESSION_EDIT_NOT_APPLIED`        | The checkout session was saved but kept a value the customer changed                                         |
| `CHECKOUT_SESSION_SEVERAL_INVOICES`        | The checkout session previewed several invoices; only the first is shown                                     |
| `CHECKOUT_SESSION_UPDATE_REFUSED`          | The API refused a change to the checkout session                                                             |
| `INVOICE_NO_LONGER_PAYABLE`                | The invoice can no longer be paid                                                                            |
| `INVOICE_PREVIEW_SKIPPED`                  | Skipped the on-demand charge invoice preview: no schedule to charge it on                                    |
| `MISSING_REQUIRED_PROPERTIES`              | Not rendering until these properties are set:…                                                               |
| `ON_DEMAND_CHARGE_REFUSED`                 | The on-demand order was refused or its payment did not go through                                            |
| `PAYMENT_INTEGRATION_NOT_RENDERABLE`       | No Adyen payment methods to offer                                                                            |
| `PAYMENT_OUTCOME_UNCONFIRMED`              | The payment outcome could not be confirmed yet                                                               |
| `PROMOTION_CODE_REJECTED`                  | The promotion code was not accepted                                                                          |
| `RECURRING_AMOUNT_UNRESOLVED`              | Could not tell the recurring part of the invoice from the one-off part; the mandate states the invoice total |
| `REQUEST_FAILED`                           | Request failed, and the block that asked for it says so                                                      |
| `TRANSLATION_LOAD_FAILED`                  | Failed to load translations for locale…                                                                      |
| `UI_COMPONENT_RECOVERED`                   | A UI component recovered from an error and carried on                                                        |
| `UNSUPPORTED_LOCALE`                       | The locale is not supported, showing en-US instead                                                           |

<!-- log-codes:end — DO NOT EDIT: auto-generated by `npm run logs:list` -->
