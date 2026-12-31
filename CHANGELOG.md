# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Invoices of the API's new types `EXTERNAL` and `EXTERNAL_CREDIT`, which the customer's previous billing system sent, no longer offer what the API refuses. The invoices list shows no pay button on an external invoice, partly paid or not, and marks an external credit note with the _Credit note_ chip. The pay-invoice screen says _This invoice cannot be paid here_ and _It was sent from another billing system_, in every language the SDK ships. The PDF of these invoices is the original file, so where none was uploaded (`external.document_id`) the pay-invoice screen, **Invoice** and **InvoiceHeader** offer no download, whatever `showDownloadButton` says, and a narrow **Invoice** does not point to the PDF. Nothing changes for other invoices or in the public types.

- A partly paid invoice now says how much is paid and how much is still due. **InvoiceDetails**, and **Invoice** with it, shows _Already paid_ and _Amount due_ under the due date when `payment_status` is `PARTIALLY_PAID`, and nothing extra for any other status. **PaymentHistory** shows the amount of every payment, and dates a payment that was registered by hand, which has no payment method to show the date with. The new rows can be styled through `sv-invoice-details__paid`, `sv-invoice-details__due`, `sv-payment-history__item-amount` and `sv-payment-history__item-date`.

## [0.1.0-alpha.41] - 2026-12-30

### Added

- Every screen and component keeps to its portal_url's scope: the permissions a `CUSTOMER` portal_url was created with (`customer.scope`). It reads the scope from the portal object the host passes, and makes no request for it. Then:
    - a request the scope does not allow is not sent: it fails as a `403 USER_NOT_ALLOWED`, as the API would answer it, and `onLog` gets the new warning `PORTAL_SCOPE_DENIED`. A subscription list must select only statuses the scope allows, and a payment must be in a context it allows; which fields an edit may change is left to the API;
    - an element whose main content the scope does not allow shows its `portal-unavailable` slot (by default the portal-not-available notice), and logs `PORTAL_SCOPE_DENIED`;
    - data the scope does not let it read is not loaded, and the block that shows it is left out — subscriptions, invoices, payment methods, wallet balances, payment acceptors and shipping addresses on the customer overview, for example;
    - the subscriptions list shows active subscriptions only when the scope lets a list select them;
    - an action the scope does not allow is not offered, and no `solvimon-action-request` is sent for it: pay, view, manage, cancel and renew, change plan, choosing pricings, downloading an invoice, ordering on-demand items, topping up a wallet, setting up and stopping an auto top-up, adding a payment method, its default and delete, and adding, editing and deleting shipping addresses and payment acceptors;
    - an active auto top-up stays visible on its wallet, without a button, when the scope grants viewing auto top-ups (`auto_top_up_config.view_list`) but not stopping them;
    - the shipping address form needs `customer.view` and `shipping_address.create`, and with a `shippingAddressId` also `shipping_address.view_list` and `shipping_address.deprecate`, as an edit stores a new address and retires the old one. Without `shipping_address.deprecate` it locks once it has added an address, since saving again would leave two;
    - the billing information form disables each field the scope does not let it change, holds only the others to their rules, and sends only those. It needs at least one of its fields granted, and offers the tax id check only with `customer.validate_tax_id`;
    - what cannot be finished without another grant needs that one too: paying an invoice needs `payment.view_method_options`; managing a subscription, topping up a wallet, setting up an auto top-up and ordering on-demand items need `payment_method.view_list`, as each is charged to a stored method; adding and managing payment methods, and the payment acceptors component, need `customer.view`; and the payment history needs `invoice.view`;
    - the payment method form in `payment` mode needs the grant to pay an invoice rather than the one to store a method;
    - Adyen payment methods are offered only with `payment.verify_details`, which completes a 3DS challenge or a redirect. When that leaves no payment method to pay with or to add, `onLog` gets `PORTAL_SCOPE_DENIED` rather than the error `NO_PAYMENT_METHODS_AVAILABLE`.

    A portal object without a scope, and every portal type but `CUSTOMER`, keeps working as before: the API alone decides.

- `@solvimon/solvimon-web/core` and the root export the checks the SDK makes, so a host can apply the same ones: `getPortalObjectScope` (the scope of a portal object), `isGranted` (whether a scope passes a check: an action with the statuses, payment context or field it needs, or `all` or `any` of a list), `getListableSubscriptionStatuses`, `getGrantedFields`, `ACTION_REQUEST_SCOPE_CHECKS` (what the destination of each action request needs, for a host routing it), and their types.

- The package root now exports everything `@solvimon/solvimon-web/core` does. Fourteen types were reachable only from the `/core` subpath: the nine per-action detail types behind `ActionRequestDetail` — `ActionRequestDetailAddPaymentMethod`, `ActionRequestDetailEditBillingInformation`, `ActionRequestDetailManageSubscription`, `ActionRequestDetailPayInvoice`, `ActionRequestDetailViewAllPaymentMethods`, `ActionRequestDetailViewAllSubscriptions`, `ActionRequestDetailViewCustomerOverview`, `ActionRequestDetailViewInvoice` and `ActionRequestDetailViewSubscriptionDetails` — and the five logging ones, `LogEntry`, `LogLevel`, `LogSink`, `ErrorCode` and `WarnCode`. A host that mounts through the custom elements imports `defineSolvimonCheckout` and its siblings from the root and has no other reason to touch `/core`, so typing an `onLog` handler or narrowing an action request meant a second import from a different subpath for types the root could have given it. The change is additive: nothing already exported moves or changes shape, and `/core` is untouched — a host importing from it today need change nothing.

- The checkout order summary now lists every tax rate the order is charged, one row per rate with its percentage and amount — `BTW (21%)` — where it showed a single **Taxes** row with the total. An order can carry more than one rate, when a session mixes rates or countries, and the customer could not see which rate produced the amount. A rate of 0% is left out and such an order keeps the single **Taxes** row, because at 0% the name the tax engine sends is often an internal placeholder rather than a tax a customer would recognise. The totals are unchanged. The rows are rendered by `@solvimon/solvimon-ui`, which this release moves from 4.12.0 to 5.6.0, and the same block appears in the charge-on-demand modal, the subscription management summary and the wallet top-up modal, so each shows the rates too.

### Changed

- Paying an invoice authorizes the payment in the `PAY_INVOICE` context, `{ type: 'PAY_INVOICE', pay_invoice: { invoice_id } }`, on the pay invoice screen, the payment method form in payment mode and a charge to a stored payment method. It was sent as `INVOICE` with the invoice in `related_resource_ids`, a deprecated context the API already saves as `PAY_INVOICE`, so the payment a host reads back is unchanged.

- `@solvimon/solvimon-ui` moves from 4.12.0 to 5.6.0. Besides the tax rates in the order summary, on screen:
    - an active auto top-up stays visible on a wallet with nothing left to top up with;
    - a self-billing invoice totals to _Total amount payable_, and where the invoice number carries a label, a credit invoice reads _Credit_ and a self-billing invoice _Self billing invoice_;
    - the menu button on a payment method, payment acceptor and shipping address shows horizontal dots;
    - the _split by_ line of a price is smaller and sits under the price's name.

- `@solvimon/solvimon-types` moves from 3.6.0 to 3.11.0, for the scope types. The other changes it brings to the public types are additive: an invoice status `FUTURE`, which a host that switches exhaustively on the status has to consider, and product categories on markups and product items.

- `SolvimonMountConfig` is now the interface itself rather than an alias for a second name, `SharedSolvimonMountConfig`, which leaves the published declarations with it. That name was exported from neither the package root nor `/core`, so no host could ever import it — it appeared in the type surface only because the alias dragged it along. The mount configuration keeps every member it had, unchanged, under the name the barrels and the README already use, so nothing a host writes today stops working. Its documentation no longer describes a base it does not extend. `ProviderProps` is collapsed the same way, over `RequiredProviderProps`, a second name no host could import either.

- The published declarations now carry only the part of `@solvimon/solvimon-types` the SDK's own types reach. That package is on a registry a consumer cannot install from, so its declarations are copied into the tarball; until now all of it was, including `ApiKey`, `ApprovalPolicies`, `IndexingSettings`, `Webhook` and a hundred other types no host could name. The copy drops from 130 files and 5976 lines to 87 and 3151, and `api/public-api.snap` — which is built by following the published declarations' imports, so it inherited the lot — from 8149 lines to 5238. Nothing a host can import changes: every section of the snapshot outside that vendored copy is byte for byte what it was.

- The browsers the SDK supports are now stated in the README and pinned in the build rather than left to Vite's default: **Chrome and Edge 98, Firefox 104, Safari and iOS 15.4**. That is the floor the bundle already had, not a new one — `structuredClone` sets Safari 15.4 and Chrome 98, and `Array.prototype.findLast` sets Firefox 104 — so no browser that ran the SDK before stops running it. What changes is that the floor is now a decision instead of whatever Vite's default happens to be, and a Vite upgrade can no longer move it silently. Constructed stylesheets and `crypto.randomUUID` are feature-detected and fall back, so neither counts towards it. The README also says where the stylesheet's newer CSS stops applying — `color-mix()`, `@container` and `:has()` — which a browser ignores rather than breaks on.

### Removed

- **Breaking:** the checkout no longer looks a missing country up at `api.country.is`, and the `disableCountryLookup` option that switched that off is gone from the mount configuration and from every element's attributes. It was the one request the SDK made to a host other than Solvimon and the payment gateway, it was on unless a host said otherwise, and it sent the customer's IP to a free third-party service to pre-fill a field the customer picks anyway.

    **What a host sees.** A checkout mounted without `configuration.countryCode` now opens with the billing country empty instead of guessed, and — because the country is what decides which payment methods and which tax apply — it offers no payment methods and shows tax and the total as skeletons until the customer picks one. That is the state such a checkout already reached whenever the lookup failed, was blocked, or had been switched off; it is now the only one. A host that wants the payment step filled in from the start passes `configuration.countryCode`. The checkout session screen never looked a country up, so it is unchanged.

    A host that passes `disableCountryLookup` drops the line — the behaviour it asked for is now the only behaviour. `api.country.is` can come out of the `connect-src` in your Content Security Policy.

### Fixed

- Two portal_urls open in one browser keep their own sessions. The identity refresh cookie is shared by the browser, so after the second signed in, a refresh for the first could come back as the second's token user. A refreshed token for another token user is now dropped and the first signs in again with its own token.

- A pricing group the customer picks one or more of — a group of plan pricings that needs at least
  one enabled — was never shown. The checkout rendered an editor for the other three kinds of group
  and silently left this one out of the Customize plan block it was already showing, while the first
  of its pricings was preselected and charged for. The customer never saw the group, never saw what
  they were paying for, and could not pick anything else in it. It is now shown as a list to tick,
  with the last ticked pricing staying on, since a plan the group enables nothing of is one the API
  refuses.

- A group that takes a single choice — an add-on group offering at most one, or a pricing group that
  takes exactly one — could put two of its pricings in the order. Making way for a new choice meant
  clearing the pricings the group offers, but a plan can change while the checkout or the manage
  subscription screen is open, and the editor for a group is kept across that change, so one list of
  pricings is never enough: a pricing the group has since been given, or one it has since dropped,
  went uncleared and stayed in the order beside the new choice. A group that allows one pricing then
  sent two, and the order was priced and charged for both. A group now makes way by dropping every
  pricing it has offered since the screen opened, so only one of them can reach the order, leaving
  alone one that has since moved to another group, which answers for it now.

- A plan whose only customization was a group of add-ons never offered them: the checkout left the **Customize plan** block out altogether, so the customer could not pick them and the merchant could not sell them. The check that asks whether a plan has add-on groups read the group's entity kind instead of its product kind and was therefore never true. Plans with seats, with one-off units, or with a pick-one group (_exactly one_ or _at least one_) reach the block through another check and always showed it, as did plans with add-ons priced on their own rather than inside a group; the ones that silently lost it were those whose only option was an add-on group the customer may take any, or at most one, of. The block and the editors inside it already handled such groups — they were simply never reached. Nothing else changes, and a plan that showed the block before shows the same thing.

## [0.1.0-alpha.40] - 2026-12-23

### Fixed

- Dutch checkout said _Verbruik_ for usage in the agreement lines and _Gebruik_ in the order summary, two words for the same thing on one screen. Both now read _Gebruik_.

- Fixed the reported `es-toolkit` advisory (CVE-2026-144776, GHSA-mc5p-3gj7-h877) in development
  dependencies. It does not reach a host: `es-toolkit` is pulled in only by `@commitlint/cli`, which
  reads commit messages, and `@commitlint/load` and `@commitlint/ensure` already allow the patched
  range, so the lockfile resolves 1.54.0 in place of 1.46.1 and no `package.json` change was needed.

## [0.1.0-alpha.39] - 2026-12-22

### Added

- A usage price given for a number of units now says how many. A band with the API's new `price_size` — the price is for that many units, with usage billed exactly, where `block_size` charges per started block — read as `$20.00 / token` in the checkout's order summary whatever the size was. It now reads `$20.00 / 1M tokens`, the same shape the per-block prices already use, and `price_size` wins over `block_size` where both somehow arrive, as it does in `ui`. A size of 1 means the same as no size at all and still reads per unit; only an exact `price_size` may be a fraction, so `0.5` reads `$20.00 / 0.5 tokens` while half a started block stays unshown. Prices with a `block_size`, and prices with neither, are untouched. The self-serve portal's prices and invoices get the same from `ui` 4.6.0.

- `@solvimon/solvimon-types` moves from 3.0.0 to 3.6.0, for `Band.price_size`. Everything the bump adds to the public types is additive: `ApiErrorResource` on `ApiError` and `ApiErrorResponse`, the `ProductLimitedTo` and `ApiRequest` modules, `WalletGrantWhen`, and new members of the `Permission` union — a host that switches exhaustively on `Permission` has new cases to consider.

- UK English (`en-GB`) joins the languages the SDK ships, bringing it to eight. It was treated as unsupported and fell back to `en-US`, which meant US date formats on a UK checkout; it now formats dates and numbers as the UK does and carries UK spelling and wording — _cancelled_, _Postcode_, _Customise plan_, _one-off_, and _delivery address_ where `en-US` says _shipping address_ — and the Adyen drop-in's stored-method button is relabelled for it as it is for the other locales. `SUPPORTED_LOCALES` and the `SupportedLocale` it derives gain the tag, which is additive: a host that switches exhaustively on `SupportedLocale` has one new case to consider, and one that passes a locale string is unaffected. The catalogue loads per locale with `import()` like the others, so no entry's bundle grew. The self-serve portal and the invoice PDF get UK English from `ui`.

- Spanish (`es-ES`) and Catalan (`ca-ES`) join the languages the SDK ships, bringing it to seven. Both are complete against the current source catalogue, and both are loaded per locale with `import()`, so a client that mounts neither downloads neither: every entry's bundle is the size it was. `SUPPORTED_LOCALES` and the `SupportedLocale` it derives gain the two tags, which is additive — a host that switches exhaustively on `SupportedLocale` has two new cases to consider, and one that passes a locale string is unaffected. The two catalogues read as machine translations reviewed once; a native-speaker pass is still to come, and the self-serve portal and the invoice PDF get the same two languages from `ui`.

### Changed

- `@solvimon/solvimon-ui` moves from 2.2.0 to 4.12.0. The two major versions in between are breaking for the Desk, not for this SDK: 3.0.0 renamed the option fields of `SelectInput` and `SearchSelectInput` and narrowed their `size`, and the SDK uses neither component; 4.0.0 carries the Desk's dark-mode chrome and a `Title` markup change. Two things do move on screen, both from the density work in 2.5.1 and 3.0.2: a form field is about 2px shorter, so the checkout's customer form ends 4px higher up, and the menu button on a payment method is now drawn as an outlined button rather than a bare icon. The order summary, the invoices list and the pay-invoice screen are pixel for pixel what they were. The upgrade also brings the price lines their support for `price_size`, so a price given for a number of units can say so, 4.8.0 adds the Spanish and Catalan catalogues the SDK now loads alongside its own, and 4.12.0 the UK English one.

- `IntlProviderProps` takes an optional `currencyDisplay`, `'symbol'` (the default, `$1,000.00`) or `'code'` (`USD 1,000.00`). It is additive and nothing a host already passes changes meaning.

- The entries that mount a customer form or a checkout grow by 1 to 3.5 KB brotli, and the budget for **BillingInformationForm** is raised to match. No new dependency comes with the upgrade: the set `ui` pulls in is the one it already had.

### Fixed

- A checkout that was told to hide the customer's email still drew the block it would have stood in: a bordered box under a "Customer information" heading with nothing inside it. The block holds the email and the billing country only, and each of its fields was behind its own check while the block around them was not, so hiding both left the frame. It now renders only when it has a field to show, which also takes the heading with it. Hiding every group already dropped the whole form, which is why it looked as though the customer details were the switch.

- A customer form with nothing in it at all — a checkout session can keep a customer for their shipping addresses alone, which are a block of their own — still took a row of the column it sits in, and the gap around it. It is no longer rendered.

- The same block, once the checkout was paid, summed up the email and the billing country whatever the session had asked for: a merchant who hid them to keep the customer's address off the screen got it shown back to the customer the moment they paid. The summary now follows the same display as the fields it stands in for, and shows nothing where there is nothing to show.

- A payment method the gateway turned down left two screens still confirming a return. The customer overview and the manage subscription screen open a form on the way back from a gateway to confirm what was authorised there, and both routed only the success to the composable that says the return is over — so after a refusal the next method the customer added by hand was taken for the one that answers it. The overview dropped them on the list instead of closing, and the subscription screen left its modal up with the plan selection it had saved for the trip still stored. Both now settle the return on a refusal, as the payment methods management screen already did, so what the customer stores next closes the surface as an ordinary add does — unless the gateway's answer is still coming, which is the one failure a form keeps the return for: its "Try again" asks about that same payment again, and the confirmation it lands is still the one the customer came back for. `AddPaymentMethodModal` reports a refusal to its host for this, which it previously dropped. The saved plan selection is deliberately kept on a refusal: the modal stays open for another attempt, and that attempt can redirect again, which is the trip the selection is saved for.

- A second payment gateway could answer for a redirect return it knew nothing about. A screen offering more than one gateway renders a form for each, and until one of them takes the record any form's failure was reported upward — but the form that confirms a return only takes the record once its gateway has started up far enough to say so. A gateway that failed to start first therefore ended the return, and the confirmation the customer came back for was then closed over the moment it landed. The form the return was sent for, named by the acceptor in the address, now holds the others off until it has answered for itself — and nobody is held off for a form that will never speak: a return neither gateway would act on, an acceptor on a gateway this version has no form for, and one whose form could not be loaded all leave the other gateways free. A Stripe form that could not finish a return now reports that, rather than going quiet.

- A Stripe redirect return left the other payment forms live while it read the outcome. A customer coming back from their bank lands on a page that has only just loaded: the form asks Stripe itself what happened to the payment, and reported nothing upward until that answer came, so nothing on the screen was pending and any other form — a second gateway, an express wallet button, the pay button — could send a second payment over the one being confirmed. The window ended worst where the read itself failed, which tells the screen the outcome could not be confirmed and is the moment nothing else should be payable. The return now claims the payment for as long as the read lasts, as an Adyen confirmation already did, and lets it go on every outcome, a failed read included.

- A checkout that opens on a trial while its price is still being worked out read `per month starting, 5 January 2027`, with the comma a word early. It now reads `per month, starting 5 January 2027`, the way the same line without a trial already did. The six translated catalogues had placed the comma correctly all along; only English was wrong, so this reaches `en-US` and `en-GB`.

- A screen whose host mounts it in a container narrower than the window crushed its content column. The content-and-aside layout went side by side from a `md:` media query, at a 320px aside that could not shrink, and a media query in a shadow root still measures the window — so in the self-serve portal, which puts the screen beside a brand column, a 768px window left the checkout's customer form 136px wide, with the country select spilling over the order summary. The two columns now wrap on their own widths: they sit side by side only while the row has room for both, and the content column stacks above a full-width aside below that. Nothing changes where the container is wide enough, and this reaches the checkout, checkout session, pay invoice, customer overview, subscription details, subscription management and payment methods screens alike.

- The invoice component split into two columns from an `lg:` media query, at an 18rem aside that could not shrink, so a host that mounts it in a box narrower than the window crushed the invoice itself. It now wraps on its own width, the same way the content-and-aside layout does: the invoice and its aside sit side by side only while the row has room for both, and the invoice stacks above a full-width aside below that. The split starts where `lg:` used to put it, so nothing changes for a host that gives the component the full window.

- A screen decided what to render from the window's width as well as laying itself out from it. The checkout put its collapsed order summary above the form, and the invoice its "download the PDF" hint, below 640px of window rather than 640px of its own box — so a host that mounts a screen in a narrow container got neither. `useViewport` now measures the element the host gives the SDK instead of the window, which also makes it follow a container that is resized after mounting.

- The checkout's order summary offered billing periods the plan version is not billed on. It built the selector from the plan version's billing period settings plus every period it found on a pricing item's `billing_period_configs`, so a yearly price on one item under a plan whose settings list only monthly added a Yearly option. The invoice preview prices only the settings' periods, so that option showed no price, and paying on it was rejected with `billing period ... is not matching one of the pricing plan version's billing period settings values`. The selector now offers the plan version's own periods only. A plan whose settings and item configs agree is unaffected.

- The checkout's order summary showed no billing period selector for a plan whose pricing items carry no `billing_period_configs`. Items priced the same on every period are configured at the root of the pricing, and the selector only offered a plan version's period when some item was configured for it as well. It now follows the plan version's billing period settings alone.

- Fixed the reported `vite` development-server advisory (CVE-2026-140097, GHSA-p4f5-76q4-ffq7) and the `semver` range-parsing advisory (GHSA-rfgr-cjwv-66j6) in development dependencies. Neither reaches a host: `vite` is this repository's build and dev server, and `semver` is pulled in only by the playground and the end-to-end test app.

## [0.1.0-alpha.38] - 2026-12-17

### Added

- A checkout session can now leave the customer type to the buyer. Where the session says `customer_type` is `EDITABLE`, the screen asks whether they are buying as an individual or for a company, with nothing preselected while the session carries no type, and keeps the fields that belong to one type out of sight until they have picked. `READ_ONLY` shows the type as text and `HIDDEN` shows nothing, as with every other group. An unpicked type the session is waiting for is flagged on the control like any other missing field. The pick is saved without a block of either type, because the API clears the other type's block when the type changes and refuses one sent for a type the customer no longer has; anything belonging to no type, such as the email, is saved alongside it, and a pick the API turns down goes back to what the session holds. A session that comes with a type and says nothing about `customer_type` behaves exactly as before.

- The checkout takes `configuration.managementUrl`: where a buyer who paid by Apple Pay manages the subscription afterwards. Apple lists a recurring payment in the buyer's Wallet with a link to that page and asks for it on every such payment, and the SDK sent `https://www.solvimon.com/account/billing` for everyone — Solvimon's own account page, for a subscription that is not Solvimon's. It now defaults to the origin of the page the element is on, which is the merchant's site or the portal's own domain, and a host with a billing page names it. Setting it after the element has mounted rebuilds the express button, so the page a host names reaches Wallet whenever it is set. This was the last Solvimon host assumed in the SDK; everything else already comes from `window.location` or from `apiUrls`.

- The README now says which origins each payment provider has to be told about, and what a host page's Content Security Policy needs — for an embed on a merchant's own site and for a portal served from a domain of your own alike. The SDK resolves Solvimon's hosts from `environment` and everything else from `window.location`, so the domain a page is served from is only ever the payment providers' business: Adyen's client key allowed origins, Apple Pay's domain registration and its `/.well-known/apple-developer-merchantid-domain-association` file, and Stripe's `payment_method_domains`.

### Changed

- **Breaking (types).** `CheckoutSessionEffectiveDisplay` has a new required `customer_type`, and `CheckoutSessionNewCustomer.type` is now optional, since a session may carry no type until the buyer picks one. A host that builds an effective display of its own, or that reads `customer.type` without allowing for its absence, has to be adjusted. `CheckoutSessionCustomerPatch` also accepts `type`, which is additive.

- The checkout now asks the subscription it sells whether VAT numbers are checked at all. `tax_settings.tax_id_validation` on the template subscription says `VALIDATE`, which offers a Check button by the VAT number and shows what came back without holding the payment back, or `REQUIRE_VALID`, which also waits for a check that says the number is valid before the payment goes out. A subscription that says nothing checks nothing: no Check button, no VIES notice, and no check on the submit.
- Where a valid tax id is required, the VAT number in the form is checked again on the submit before anything is authorized, so a number changed after it was checked by hand is never paid on unchecked.

- Internal only, with no change to what a host sees: rules that were written out more than once now have one definition each. The invoice-no-longer-payable refusal is recognised and logged in one place for all four payment paths, a shipping address is mapped to the form's fields in one place for both the standalone form and a checkout session, what a subscription renews at is worked out in one place for both checkout screens, and the order summary draws every charged line through one row component. The log codes a host receives through `onLog`, and the public type surface, are unchanged.

### Fixed

- A wallet balance block that fails no longer reaches a host as an error. The customer overview, subscription details and the **Wallet balances** component all draw their own **could not load wallet balances** and carry on with the rest of the screen, and the SDK already keeps that failure out of the screen's load — but the request itself was still reported at error level, so a host alerting on it was paged for something the customer had already been told. It is now a warning, under the same `REQUEST_FAILED` code, whether the API refused the call or never answered it. Every other failed request is unchanged.

- A wallet balance the SDK reloads by itself no longer leaves a rejected promise on the host's page when that reload fails. The customer overview and the subscription details screen both reload the balances after a top-up, an automatic top-up rule saved, or one cancelled, without waiting for the answer — so a reload that failed, on a 500 or on a token that expired while the top-up was out, surfaced in the host's page as an `unhandledrejection` with nothing of the SDK behind it to explain it. A host whose monitoring listens for those saw an unexplained failure of its own page. Both screens now keep the failure where they already showed it, under **Could not load wallet balances**, and the request service reports the failed call once as before. Nothing changed about what `onLog` is told, and no log code was added.

- Apple Pay no longer reports a buyer whose device has no Apple Pay as a failure. Every absence was one `APPLE_PAY_ERROR`, so the ordinary case — most browsers — buried the two that are a merchant's to fix, and a host piping `onLog` into their monitoring saw an error on every page view from a Windows laptop. A device that cannot pay is now the new `APPLE_PAY_UNAVAILABLE` warning; a page not served over `https` and a domain Apple refused at merchant validation stay `APPLE_PAY_ERROR` and now say which they are. A failed merchant validation is the only place a domain that is not registered for the merchant identifier, or whose association file is not being served, can be told apart from a device that simply has none.

- A drop-in that fails to come up now names the Adyen client key and environment it was built with, alongside the page's origin that every entry already carries. An origin missing from the client key's allowed origins is the likeliest reason a form fails on a domain that is otherwise live, and the report had nothing in it to check that against.

- Every screen that reads the customer's stored payment methods now says so when reading them failed, instead of showing the screen of a customer who has none. Only the payment methods screen did: the customer overview and the **Customer payment methods** component offered to add a first method, **Subscription details** dropped the method the subscription is paid with, **Manage subscription** offered an empty picker, and **Pay invoice** — where it costs the most — asked for a card the customer may already have stored. All six now put up one notice, and each keeps what it can still do: the invoice is still payable with a new method, a method can still be added, and a reload that fails leaves the methods already read on screen. Hosts hear it as a new `PAYMENT_METHODS_LOAD_FAILED` error, named once where the methods are loaded, rather than only the request service's generic `REQUEST_FAILED`.

- A list that cannot be loaded now says which list it was. `COLLECTION_LOAD_FAILED` reached a host with nothing but the failure itself, and a customer overview reads three lists at once — invoices, subscriptions and payment methods — so one failed list looked like any other and whoever triaged it had to guess which. The report now names the list, and the page it was asking for: a customer who pressed for more rows and got none is a different thing to look into than a screen that never filled. A failure the request service already reported is still reported once, by it.

- A screen whose first load fails now says which screen it was and which of its calls failed. `INITIAL_DATA_LOAD_FAILED` carried nothing either, and a screen hands several requests over together — subscription details hands four — so whichever failed first decided the report, and a missing subscription read exactly like a customer the API could not return. The report now carries the screen or component the load was for, and the status and request id of the call that failed, in the keys the request service already reports a failed call under.

- An entry that never downloads is now reported as `ENTRY_LOAD_FAILED` rather than under the code a mounted screen uses for data it could not load. Both arrived as `INITIAL_DATA_LOAD_FAILED`, so a host could not tell a screen whose chunk never arrived — its own asset hosting or network — from a screen that mounted and could not read the API, which is ours. A host alerting on a failed entry load has a new code to watch for; the context it comes with is unchanged.

- A list the API answered with something other than a page of rows is now a failed load wherever it is read, decided once by the request service instead of three times above it. Asking for a collection was a type-level promise and nothing more: the body was handed on as rows without anything having looked, and every layer above arranged for itself — one asked for rows, one asked only that a `data` key was there and handed `data: null` to the screen, and the services that call the request service directly asked nothing at all. The check now sits where the response, the URL and the request id are, so a 200 that is not a page is reported once, with the endpoint that sent it and under the status the API really sent, and reaches the caller as the `ApiError` every other failed call does. A page whose body carries no `links` is still a page of rows, and still loads.

- A list whose load fails now says so to the host, instead of going quietly empty. Every list that loads a page at a time — invoices, subscriptions, payment methods — keeps its own failure so the rest of the screen carries on, which is right for a call the request service has already reported. Anything else that came out of the fetch reached nobody: a mapper that threw on the rows left the list empty while `onLog` heard nothing at all. Those now report as `COLLECTION_LOAD_FAILED`, and a call the request service reported is still reported once, by it — as is a failed list of payment methods, which the screen already named for itself.

- **Top up**, **Auto top-up**, **Charge on demand** and the payment methods modal now leave one way out of a payment step the gateway never answers for. Each refused every way of closing while a save was in flight — the close button, the footer's cancel, the backdrop, and Escape is off in these dialogs — so a customer whose gateway step died, by closing the issuer's window or by the gateway simply not coming back, had nothing left but reloading the page. While the gateway is waiting on them, the dialog now offers **Stop and close**, which ends the attempt and shuts the dialog rather than stepping back to where they came from with the save still out. A save the gateway is working on by itself still holds the dialog, and a stray click beside it still cannot drop one.

- A gateway asking the customer something inside the add payment method step — a 3-D Secure challenge, a QR code — is now visible and answerable, everywhere that step appears: the add payment method modal, **Top up**, **Auto top-up**, **Charge on demand** and the payment methods modal. Each dialog covered itself for as long as the save was out, challenge and all, and that cover takes the clicks: the customer could see what they were being asked and had no way to answer it, so the payment could only time out. Each now lifts its cover while the gateway waits on the customer, and puts it back the moment the gateway takes the answer. The add payment method modal, which owns its own footer, also offers one way out while it waits rather than a Save that would be refused.

- A host is no longer told that a screen's initial load failed when only its wallet balances did. The subscription details and customer overview screens render their own message for that block and go on showing everything else, but the fetch sat alongside the critical ones, so `onLog` received `INITIAL_DATA_LOAD_FAILED` at error level for something the SDK had handled — which, piped into a host's monitoring, reads as a screen that failed to load. The failed call itself is still reported.

- Manage subscription says it does not know yet, rather than yes, when asked whether a payment method can be added to a subscription it has not loaded. The form that offers adding one is drawn only once the subscription has landed, so nothing was on screen to act on the premature yes, but the form offers it unless told otherwise and the confirmation of a gateway return had to work around the answer rather than read it. Both now take it as it comes, and a subscription that accepts no gateway is still never offered one.

- A payment form held while a payment is on its way is now out of the keyboard's reach as well as the pointer's. It was only dimmed and made unclickable, so a gateway's own fields still took an Enter — a customer could switch method or retype a card while the payment they had started was on its way. The pay-invoice screen already did this; the checkout and every screen that offers adding a payment method now do too. A form the gateway has put through keeps whatever its drop-in leaves behind out of reach in the same way, while its confirmation stays readable to a screen reader — including on a checkout session, which goes on waiting for its completion for up to a minute after the payment itself is through, and which held the form for all of it. A form the gateway is waiting on, such as a 3DS challenge drawn inside it, stays within reach as before.

- After a gateway's confirmation, the add payment method modal on Manage subscription offers one Done button rather than a Save for a method that is already stored and a Cancel that read as undoing it. The payment methods screen already said Done; both now take the word from one place.

- A payment method confirmed after a gateway redirect opens above the list on the payment methods screen, where the browser restores the page, with the button that closes it beside it. A customer with several stored methods came back to a screen that looked unchanged, the confirmation having rendered below the fold. A form the customer opens themselves still opens under the list, where they pressed the button.

- An express wallet payment, such as Apple Pay, now holds off every payment form on the checkout while it goes through, and a card payment on its way holds off the wallet. The wallet sheet is mounted beside the forms rather than inside them, so neither was holding the other off: while the sheet was up, an Enter in a card field below it could send a second payment for the same order and the pay button stayed live, and a sheet opened over a card payment could charge alongside it. The screen now hears that a wallet payment is on its way and holds the forms and its button until it is over, and it turns a sheet down while a card payment is going rather than letting it start a second one. A payment the customer was redirected for is likewise confirmed only once the screen is free to hear the answer, rather than completing with nothing left to report it to.

- Confirming a payment the customer was redirected for, such as iDEAL, holds off every other payment form while the gateway is asked how it went. The confirmation never said it was in flight, so for the second the customer was back on a freshly loaded page, every other form was live and could take a second payment for the same order.

- Only the form that has a payment on its way reports what happened to it. A form that never submitted could still report a failure — from a redirect result it could not read, or a payment-details call that would not go through — and the screen took it for the outcome of the payment in flight, re-enabling its pay button or telling the customer their payment could not be confirmed while it was still going. A stray success marked the wrong form as the one that paid. A payment nothing can answer for no longer leaves the screen waiting on it for good either: a wallet payment the gateway abandons, and a redirect confirmation whose call cannot be made at all, are both reported rather than held silently — the wallet one as a payment that may still go through, since its charge may already be with the gateway.

- A payment form whose gateway changes under it now claims the payment in flight by the rule that gateway asks for, rather than the one the form was first rendered with. The two gateways deliberately claim at different moments, and the form kept whichever asked first, which could leave the other forms unheld for the whole window the hold-off exists to cover.

- Payment options naming the same payment acceptor twice render one form rather than two the hold-off cannot tell apart. Two such forms shared one identity, so neither held the other off and both stayed payable. The one form offers everything either entry named, so no way to pay is lost to the dedupe.

- A payment on its way through one gateway form now holds off every other form on screen, including one of the same integration. A billing entity can put two payment acceptors on one integration, and a payment keeps both, so two such forms can be up at once — and they shared the record of the payment in flight, which meant neither held the other off. A gateway form takes an Enter in its card fields or its own wallet button without the screen asking, so the customer could be charged twice.

- Once a payment or a payment method goes through, the gateway form that took it is the only one left on screen. A customer whose options carry two gateways saw the one that succeeded swap its fields for a confirmation while the other kept a full, live form underneath it — and a gateway form takes an Enter in its card fields or its own wallet button without the screen asking, so a second method could be stored that nobody asked for. It only showed where a screen leaves the form up after it succeeds, which is what the confirmation of a gateway redirect does.

- A payment method added through a gateway that redirects, such as iDEAL, is confirmed in view on the payment methods screen. The screen closed its form the moment the gateway's confirmation landed, a second after the customer came back, so all they saw was a flash — and the list it left them with is the host's to reload, which the SDK cannot promise had happened yet. The confirmation now stays up, with a Done button under it, while a method added without leaving the page still closes the form as before.

- A gateway's redirect return is acted on only by the element that sent the customer away. The return carried the payment acceptor and nothing else, so on a page holding more than one of the SDK's elements — a pay-invoice beside a subscription or a customer overview — whichever matched the acceptor first confirmed the answer and took the parameters out of the address, leaving the element that was actually waiting for it unable to confirm anything. The return URL now also names what the customer was sent away for — paying, or storing a method — and both the screens that open a form and the forms that confirm a return act only on their own. Elements doing different things can share an acceptor; two doing the same thing still cannot be told apart, so those still need one each. A return from a version before this one names nothing and is still answered, so a customer part-way through one is not left stranded.

## [0.1.0-alpha.37] - 2026-12-10

### Added

- A release gate that runs a host which is not us: a plain TypeScript page with no framework of its own, built by a bundler against the package `npm pack` produces, driving a checkout session, a mount that fails, two instances on one page and the `sv-*` styling hooks. The only browser fixture until now was our own Vue app linked to the workspace, so nothing proved the published package works for anyone else. The README now also says which Vue compile-time flags a host's bundler has to define, which is the first thing this gate found.
- A release check that fails the build if anything in the repository could publish to npm with a token beside trusted publishing: an authentication line for `registry.npmjs.org`, or a publishing job without `id-token: write` or without its `npm` environment. The lockdown was recorded only as unticked boxes in a comment, so nothing noticed a fallback path being added back.
- `returnUrl` and `disableCountryLookup` on `createSolvimonCore` and every element: where a payment gateway returns the customer to, in place of the page the element is on, and a switch that stops a form with no country from looking one up by calling `api.country.is` — the one request the SDK makes to a host other than Solvimon. The README now writes down the whole contract: which query parameters the SDK reads, which it removes from the address, when it writes history, and which hosts it contacts.
- `configuration.invoices` on `customer-overview`, carrying the `showPayButton` and `showViewButton` options its embedded invoices list already took standalone. A host embedding the overview could not hide either, so it got buttons whose actions it had nowhere to send.
- `tagPrefix` on `createSolvimonCore`, which registers this SDK's custom elements as `<prefix>-<id>` rather than `solvimon-<id>`, so a page can carry two SDK bundles — two versions, or a host embedding a page that already embeds the SDK — each on its own tags. `SolvimonTagConflictError` is exported for a host to tell a tag clash from any other mount failure.
- `solvimon-billing-information-saved` and `solvimon-subscription-changed`, so a host can refresh its own copy of a customer or a subscription when the SDK writes one. Both are sent once the API has confirmed the change rather than when the form has sent it, and the billing event carries `changed`, which is `false` for a submit that found nothing to store — a host refreshing on every submit is as wrong as one that never hears about a real write. Until now both writes were visible only inside the SDK's own UI.
- `solvimon-checkout-session-completed`, a cancelable event the checkout session sends when it finds a session that was already complete rather than one paid here, such as a link opened a second time. The session's redirect to its success URL now asks the host on every path that can reach a completed session — the first read, a save that answers completed, and the polling after a payment — where only the last of the three was cancelable before, so a host could lose control of navigation through no fault of its own. A payment made here still sends `solvimon-payment-succeeded`, so the two remain distinguishable.
- `apiUrls` on every element and on `createScreen`/`createComponent`: base URLs for the Solvimon services that element calls, each replacing the one its `environment` names. A host that routes SDK traffic to its own infrastructure no longer has to replace `window.fetch` for the whole page, which saw every other request matching the same prefixes and guessed the target service from the path. The setting is per element, a service left out keeps its environment's URL, and a URL that is not absolute `http(s)` is refused rather than resolved against the host page. Elements sharing a portal token but not their service URLs now keep their sessions apart, since an access token one service issued is not another's to accept.
- `createScreen` and `createComponent` now hand back a `mounted` promise alongside `unmount()`, saying whether the element attached, the entry failed to load, or the mount was cancelled. A failed result carries the error and a `retry()`, so a host can show its own fallback and offer another go instead of a blank page. A failed chunk load is no longer an unhandled rejection for a host without an `onLog` — such a host now hears about it through `mounted` rather than through the browser. `attached` means the element is in the container, not that its data is in: `solvimon-ready` still says that.
- A checkout session shows the shipping addresses of each of its customers. Where the session leaves them editable the buyer fills them in with the form the checkout already uses, adds up to five and removes the ones they added themselves; where it marks them read only they are shown as text, and hidden they are left out. A subscription whose customer has more than one address asks which one it is shipped to, and an address or a choice the session still needs is shown before the payment rather than only disabling the pay button.

### Changed

- The SDK is built against `@solvimon/solvimon-types` 3.0.0, up from 1.10.0, so the types it exports describe the current API. Among other things, `Payment['result']` can be `PENDING_REVERSE` or `PARTIALLY_REFUNDED`; a host that handles every result exhaustively has to handle both. The payment history on invoice details shows them as pending and refunded attempts.
- Other exported types are looser than before, so a host with strict TypeScript may have to handle values that were never missing in its types:
    - On `Payment`, `payment_method_id`, `external_reference`, `customer_id` and `payment_acceptor_id` are optional. `payment_method_details` can also be a wallet balance (`PaymentMethodDetailsWalletBalance`) rather than a `PaymentMethod`. `auto_rescue` is deprecated in favour of `dunning_action_details`, which has the same shape.
    - `PaymentExtended`'s `customer` is optional.
    - The `rate_card.start_at` of a `PricingPlan`, `PricingPlanVersion` or `PricingPlansVersionInfo` can be absent or `null`.
    - `owner_user_id` is optional on `QuotePayload`, `QuoteInitPayload` and `QuoteUpgradeActionPayload`.
    - A `PricingPlanSubscription`'s `inactive_periods` can be a `PAUSE`, and their `type` and `end_at` are optional.
    - `TaxIntegrationPayload`'s `authentication` is optional.
- Some unions a host may handle exhaustively gained values: a subscription's `status` can be `PAUSED`, a `PricingPlanSchedule`'s `type` can be `PAUSE`, and an e-invoicing `processor` can be `SOLVIMON`.
- `WorkflowUsageTrigger` no longer has `meter_value_calculation_id`. It is now a `UsageLimitMeasure`: a `METER_VALUE` with `meter_value`, or `CREDITS` with `credits`.
- State the SDK keeps for the length of a payment gateway's redirect — the checkout's form, and the plan and add-ons on **Manage subscription** — now goes through one helper rather than a copy per screen, so the time it stays good, what happens to a value from a moved clock and what is done about storage that refuses are decided once. A screen's own state is stored under the same key as before, in a slightly different envelope, so an entry written by an earlier version is dropped rather than restored: a customer who is mid-redirect while a host picks up this version fills the form in again.

### Removed

- `customer.options` (`edit_customer_details`, `download_invoice`, `pay_open_invoice`, `combine_open_invoices`) from `CustomerPortalUrl` and `CustomerPortalUrlPayload`. The SDK never read it. A host that sets or reads it through these types gets a compile error and can delete it.

### Fixed

- The plan and add-ons picked on **Manage subscription** survive a payment gateway's redirect. Adding a method with iDEAL or a 3-D Secure challenge navigates away from the page, and the screen came back with every choice reset to what the subscription already had, so the customer had to pick the upgrade again. The choice is kept for the length of the trip and put back on the way in, and anything it names that has since gone — a plan no longer in the group, a pricing the plan no longer holds — is dropped rather than restored.

- A payment method added on **Manage subscription** through a gateway that redirects, such as iDEAL, is now confirmed when the customer comes back. The screen never looked for a redirect return, so the modal whose form is the only thing that confirms one stayed closed, and what the customer had authorized was never stored. The customer overview and payment methods management already did this.

- A payment method added through a gateway redirect, such as iDEAL, no longer confirms behind a modal that closes before the customer can read it. The customer overview reopens the modal on their return purely to confirm what they authorized, and it closed itself the moment the confirmation landed a second later, so the only feedback on a method being stored was a flash. It now stays open on the list the new method is in, while a modal the customer opened to add a method still closes once one is stored. That list no longer says the customer has no payment methods while it is being reloaded, which is what it claimed for a moment to anyone who had just stored their first one.

- The Done button shown once a subscription change is confirmed no longer depends on the host having a customer overview to navigate to. It still asks for one, which is what the portal follows, and now also returns the screen to the subscription as the change left it, so an embed that does not handle the action is no longer left with a button that does nothing.
- Two SDK bundles on one page no longer mount each other's components. A tag already defined by another script was reported as this bundle's own, so the core then created the _other_ bundle's element — a host asking for a checkout could get whatever that one renders. A tag owned by another constructor is now a `SolvimonTagConflictError`, reported through the mount result rather than used.
- A Stripe checkout with nothing to pay now opens the payment form: at a zero amount the Payment Element is mounted to set the method up rather than to charge it, which is how such an authorization is carried out. Stripe refuses a payment of zero, so a free trial or a checkout session with a total of zero had no form to fill in. Paying one needs the API to authorize a zero amount through a SetupIntent, which is not released yet.
- Adding a payment method after one was already added in the same open modal now gives an empty form. The payment methods, top-up, auto top-up and charge-on-demand modals keep their panes mounted, so the gateway's confirmation from the first method was still standing when the pane was stepped into again: it read as though a method had just been added, and left no fields to fill in. Closing the modal and reopening it was the only way back to a form. A form the customer stepped away from without finishing is still kept as they left it.
- When the API refuses a top-up (a 400 on `pricing_items.<n>.pricing_item_id`, which it sends for a wallet that is not active), the top-up and automatic top-up modals say "This wallet isn't active, so it can't be topped up.": on the preview in place of the total, and in the top-up modal under a refused charge. Once a refusal has come back, the top-up modal's confirm button is disabled: after a refused preview until another option previews priced or the modal is reopened, after a refused charge until the modal is reopened. A host's `onLog` hears a refusal as the warning `ON_DEMAND_CHARGE_REFUSED` rather than the errors `INVOICE_PREVIEW_FAILED` and `TOP_UP_FAILED`, which stay for a preview or charge that really did fail: the preview runs on every change, so a refusal the SDK answers itself was raising an error per keystroke.
- Correcting a shipping address no longer keeps failing after an edit whose new address was stored but whose old one could not be retired. Saving again changes the address just stored, and sent that change with everything the form creates an address with, including `customer_id`, which the API refuses on an edit. An edit now sends only the fields it may change: `reference`, `description`, `recipient` and `address`.

### Security

- Fixed the reported `minimatch` cache-key advisory (GHSA-3924-r96c-gp9w) in development dependencies.

## [0.1.0-alpha.36] - 2026-12-04

### Changed

- A VAT number in a checkout, and in a checkout session, is checked before the order is sent. One that comes back invalid holds the payment back and says so above the pay button, where a failed payment is reported; a check VIES could not answer is asked again on the next press, rather than leaving the button doing nothing. A number the form is not asking this customer for — a personal purchase, or one a session does not let them edit — is not checked and holds nothing back, and neither does a platform that does not check tax ids, which answers `NOT_VALIDATED`.
- The checkout's VAT number field no longer carries a **Check** button of its own: the check runs on submit, where it blocks. The billing information form keeps its button, and its notice below the field.
- A VAT number the form's own rule already rejects is not sent to the check: the field says what is wrong with its format, where the check could only answer that it could not check it.
- The pay button works while a VAT number is with the check, so a press is visibly doing something.
- The promotion code, what it and the payment report, and the pay button sit closer together: they are one block now, rather than each taking the gap the aside puts between its sections.
- A report that the Adyen drop-in has no methods to show now says what they were asked for: the country, the currency and whether the amount was zero. An acceptor that offers nothing anywhere read the same as one that offers nothing in that country.

## [0.1.0-alpha.35] - 2026-12-03

### Added

- Log code `INVOICE_NO_LONGER_PAYABLE`, a warning raised when an invoice is paid or no longer final by the time the customer pays.

### Fixed

- An add-on whose one-off item is priced as a fixed amount rather than per unit no longer gets a quantity stepper, and no units are sent for it. The invoice preview rejects units on such a config, so picking the add-on left the checkout showing no price at all.
- PayPal on an Adyen checkout no longer refuses the order with "Expected intent from order api call to be authorize, got capture". The form named the intent itself instead of leaving it to the payment method configuration Adyen returns, which is the one the merchant's capture settings create the order with. A zero-amount form still asks PayPal to tokenize.
- The tiered price of a seat in the checkout opens with the keyboard and tells a screen reader whether it is open: it is a button with `aria-expanded`, where it was a focusable div only a click opened.
- A payment's outcome is announced to a screen reader when it appears: the card that says a payment went through is a `status`, and one that says it failed an `alert`.

### Changed

- An invoice that can no longer be paid — paid in the meantime, or no longer final — is reported as `INVOICE_NO_LONGER_PAYABLE`, a warning, instead of as a refused payment. Nothing was charged and no gateway was asked: the screen reloads the invoice and shows that it is paid, as it already did. Stored methods, Adyen, Stripe and Apple Pay all report it the same way.
- An error the Adyen drop-in reports now carries Adyen's own message, how long the drop-in had been up, which mount attempt it was and whether the page was in front of the customer. Adyen raises some of these on a timer of its own, and the context tells a drop-in that never finished starting from one the customer was using.
- A request the API refuses, with a 401 or a 403, is reported as one issue per status however many calls a screen makes. A link the API refuses is refused for everything it asks, so a single customer overview filed an error per endpoint for one condition. A status the caller expects still groups by endpoint. The path stays in the context, and the screen still reports its own failure.
- A request that never reaches the API — a dropped connection, a customer who went offline, a page navigated away mid-request — is reported as one issue however many calls a screen has open, instead of one per endpoint. It stays an error, and says so: "Request did not reach the API".

## [0.1.0-alpha.34] - 2026-12-02

### Added

- A host can set design tokens on an embed: `designTokens` takes a map such as `{ '--color-bg-chrome': '#eae5df' }`, applied inside the shadow root on top of the defaults and the palettes generated from the brand colours.

### Fixed

- A one-off item priced on demand is no longer bought at checkout: it gets no quantity stepper and its units are left out of the invoice preview and the subscription, which the API rejects them on. An item priced both one-off and one-off on demand now sends units for the one-off price only.
- The sliding panes a modal steps through no longer throw when a render flushes after the page's `HTMLElement` is gone. The error was raised from outside any test, which failed CI runs while every test passed.
- Subscription details offers a top-up when the plan sells one with a choose-your-amount price, even if the customer has no wallet yet. Before, it offered one only on a wallet the customer already had. The new wallet is listed at zero, in the subscription's billing currency, and offers no automatic top-up until the first top-up creates it; the customer's other wallets keep theirs. A price set per currency or billing period counts too. This needs `@solvimon/solvimon-ui` 1.38.2, whose `WalletBalances` offers no auto top-up on a row without a `wallet_id`.

### Changed

- A one-off item priced on demand says so in its description: "€100.00 per unit, one-time, on demand".
- The components style themselves from Solvimon's shared design tokens and Tailwind preset (`@solvimon/design-tokens`, `@solvimon/tailwind-config`), by way of `@solvimon/solvimon-ui` 2, so an embed matches Solvimon Desk and the customer portal. An embed without a brand takes the shared Solvimon palette instead of the SDK's own blue, and a host's brand colours now win over the defaults inside the components, which they did not before. The public API and the `.sv-*` styling hooks are unchanged.
- The components need a browser that supports `color-mix()` and `@layer` — Chrome 111, Safari 16.2 or Firefox 113 (Baseline 2023). An older browser drops the tinted surfaces and the default palette, falling back to inherited colours.
- Releases are published from GitHub Actions through npm trusted publishing (OIDC) instead of a stored npm token, and each version carries a provenance attestation linking it to the commit and workflow run that built it.

## [0.1.0-alpha.33] - 2026-11-26

### Added

- Self-billing customers manage the bank accounts they are paid into (payment acceptors). The customer overview shows a **Payment acceptors** block (`.sv-payment-acceptors`) to a customer with the `SELF_BILLING` role, with up to three of them and a count of the rest. **Manage** opens a modal that lists every payment acceptor and adds, edits and deletes them in place; without any yet, **Add payment acceptor** opens it on adding. Editing one keeps its stored bank address. Deleting a payment acceptor archives it, so invoices that used it keep it. Only active payment acceptors are listed, since they are the only ones a payer can pay into.
- Subscription details shows a self-billing subscription's payment acceptors: the ones chosen for it, or every active one when none is. **Manage** opens a modal to choose them, with **Use all payment acceptors** for every active one including ones added later, and to add a new one. Choosing needs `POST /v1/portal/pricing-plan-subscriptions/{id}/set-payment-acceptors` with `payment_acceptor_ids`. A new bank account is stored without a reference, which the portal generates.
- When the API refuses a change to a payment acceptor, the customer is told in their language: a refused field shows on that field, and a delete refused because an active subscription is set to use the payment acceptor says to choose others for it first. The API's own message goes to the logs.
- Log codes `PAYMENT_ACCEPTORS_LOAD_FAILED`, `PAYMENT_ACCEPTOR_SAVE_FAILED`, `PAYMENT_ACCEPTOR_DELETE_FAILED` and `SUBSCRIPTION_PAYMENT_ACCEPTORS_SAVE_FAILED`.
- Standalone `customer-payment-acceptors` and `subscription-payment-acceptors` components, with read-only mode and configurable summary length. The existing overview and subscription screens accept the same options and let hosts hide their embedded block. Successful writes emit `solvimon-payment-acceptor-changed` or `solvimon-subscription-payment-acceptors-changed` with IDs and, for assignment, the explicit `all-active` or `selected` mode.

### Changed

- `CheckoutSessionReadableCustomer.effective_display` may now be absent or `null`, as the API sends it on an existing customer's entry. A host that reads it must handle both.
- The count of on-demand items a subscription's on-demand items card leaves out (`.sv-on-demand-items-card__more`) is a smaller box in small text, in the same style as the payment acceptors block's count.

### Fixed

- The checkout-session screen no longer fails to render when the session includes an existing customer (an entry by `customer_id`).
- The top-up modal no longer requests a total for an amount outside the top-up's minimum or maximum, which showed "Unable to calculate the total" beside the amount's own error.
- The pay-invoice screen recognises an invoice as paid from its `payment_status`, not only from the deprecated `paid` flag. An invoice the API already counted as paid kept offering the pay form, and every attempt was refused.
- The pay-invoice screen offers a payment only on an invoice the API accepts one for: a final, non-credit invoice with an amount left open. Instead of a form whose every attempt was refused, a draft says it cannot be paid yet, a credit note that it has nothing to pay, an invoice with nothing left open that there is nothing left to pay, and a voided or archived one that it cannot be paid, each with the invoice download.

## [0.1.0-alpha.32] - 2026-11-25

### Added

- The checkout's usage prices state a price per block of units, such as "$0.02 / 1M tokens", and a price set per condition gets a row per condition under its name, such as "on_demand $12.79 / GPU-hour" and "spot $6.39 / GPU-hour", in the plan's order. A block size is shortened only where that loses nothing (12,500 is 12.5K, 1,234,567 stays whole). A row is labelled by the condition's name when it has one, or else by the value it matches, and the one price without a condition is "Other". A price still shows its name alone when its conditions match more than one value, are not an equality, or are on different properties without a name, when more than one of its prices has no condition, or when one of them has no single flat rate; so does a block of an amount.

### Changed

- solvimon-ui 1.33.1 brings these changes to the screens and components that show them:
    - A prepaid money (BALANCE) wallet's card lists its balance, the part reserved by open invoices, pending top-ups and upcoming grants. A wallet-balance payment method gets its own row, an invoice shows the part paid from the prepaid balance, and a credit note the part credited to it.
    - A markup included in the price shows in the price, not as its own line.
    - An invoice line priced on a reference value shows that value.
    - With forward billing, deduction lines show the original customer's name, as revenue lines already did.

### Security

- Fixed the reported `minimatch` denial-of-service advisory (GHSA-g3hv-75wg-m249) in development dependencies.

### Fixed

- The checkout's usage prices keep a product's name on one line when it fits. The name and its price no longer get half the width each, so a name with no price beside it uses the whole row, and a price is not broken over two lines when a long name wraps.
- The top-up modals find the price of a top-up item that is priced per currency or per billing period. Before, they only read a price set on the item itself. A money wallet offers only the prices in its own currency. A credits wallet offers only those in the billing currency of the subscription the top-up is charged on. The **Top up** and **Auto top-up** buttons now show for such an item too (solvimon-ui 1.33.1).
- `checkout-session` loads again. It read each subscription's plan from its template, which a checkout session's token is refused (`SUBSCRIPTION_LOAD_FAILED`); it now reads the plan from the session, with `expand[]=ALL`, and charges the pricings of the version the session resolves. `CheckoutSessionSubscription` gains the read-only `name`, `billing_currency`, `billing_period`, `billing_entity_id`, `billing_entity` and `pricing_plan_schedule_infos`.
- `checkout-session` shows that it cannot be loaded when a subscription comes without its plan, instead of loading for good.
- The SEPA mandate in `checkout` and `checkout-session` names the invoice's billing entity, falling back to the subscription's. A session's billing entity can follow the customer's country, which the subscription's leaves out.

## [0.1.0-alpha.31] - 2026-11-18

### Added

- A checkout plan billed on usage lists its usage prices in the order summary. The + Usage line (`.sv-order-summary__usage`) now sits between the product lines and the totals, says how often usage is billed, such as "Billed monthly", and opens to the prices under their pricing category. Each price is a row (`.sv-order-summary__usage-price`) with its rate, such as "€0.05 / transaction" or "1.19% of transaction value", and a tiered price has a row per band. A price no single rate describes, such as one per block or per condition, shows its name alone. A customized price shows its customized rate, and an add-on or group member counts only once it is picked.
- Each line of the checkout's order summary starts with how many of the product it charges (`.sv-order-summary__quantity`): the seats or units its invoice lines bill, summed over the tiers of its price, or 1 for a fee. A count of a thousand or more is cut down to whole thousands, millions or billions, with a + when anything was cut off (9,592,920 is 9M+), and shows the whole number on hover. A discount, and a line of several prices, show none. The counts share the width of the widest, so the product names line up. The collapsed summary on a small screen shows no counts.
- `createScreen` and `createComponent` take an `on` option, listeners for the element's events by name, typed as `SolvimonEventListeners`. The core adds them before the element is in the page, so they hear even an event dispatched as it starts, such as a checkout's `solvimon-payment-succeeded` after a return from 3-D Secure.
- A `checkout-session` screen (`<solvimon-checkout-session>`, `@solvimon/solvimon-web/screens/checkout-session`) for a `CHECKOUT_SESSION` portal object, built on the same components as the checkout. It reads the session from `GET /portal/portal-urls/{id}`, saves the customer's edits with `PATCH` on the version it read (reading the session again when another edit came first), and prices the order with `POST /portal/portal-urls/{id}/preview`. It shows a form for each customer the session creates, with each group of fields editable, read-only or hidden as the session's `effective_display` says and the customer type fixed, and marks the fields in `missing_fields` as required. A customer whose groups are all hidden gets no form. An organization's form also shows its registration number (with the customer details) and whether it is tax exempt, with the reason (with the tax ids), editable or read-only as those groups are. Each subscription gets a section with the seats and units the session lets the customer change, within the session's range and starting from its `starting_values`, and a promotion code field where the session allows one. A quantity the session does not let the customer change is left out of it (the order summary shows it), and a subscription with nothing to change gets no section. When the invoice it shows covers the subscriptions of more than one customer, the order summary lists the invoice's lines in a block per customer, headed by the customer's name, with the names of its subscriptions as the first line (`.sv-order-summary__section`), from the preview's `per_subscription`, above the totals of the whole invoice. With more than three customers each block starts closed, as a card like the **+ Usage** one headed by the customer's name and the total of its lines; it opens on that header. A subscription is shown by the name the session gives it, else by its template's. The order summary's usage prices come from each subscription's own schedule, listed once per schedule, with only the add-ons and group members that schedule enables. It shows the total, the session's note and a **Cancel and return to {seller}** link to `cancel_url` (the invoice's billing entity by its legal name, or just **Cancel and return** while none is known), with `{CHECKOUT_SESSION_ID}` replaced in both URLs. A completed session redirects to `success_url`; a failed or processing one, and a link that expired, was revoked or closed, shows a notice instead, also when the handle exchange answers `410`. It takes the payment with the methods the session offers, from `POST /portal/payment-method-options` with only the link's id, loaded again once a save changes the total, the invoice's billing entity or the paying customer's country (a failed reload keeps the methods on screen unless the payment acceptor was refused), and authorizes it on the session at the version the total on screen was priced at, without an amount; it offers no express payment methods. Once paid, also after a 3-D Secure or other redirect back, it reads the session again, waiting longer each time, for up to a minute, and once it has completed sends `solvimon-payment-succeeded` (`detail: { componentName }`) and redirects to `success_url`, unless a listener cancels the event, which keeps the customer on the completed notice; a failed session, or one still processing after that minute, shows its notice. It sets the payment methods up for the country of the paying customer: as typed in that customer's form, else as the session holds it, or for a customer that already exists, that of the previewed invoice's customer. A payment refused because the session changed in the meantime is priced again for the customer to check and pay, one refused because another payment of the session is in progress shows as not gone through while the screen follows the session and moves on once it is no longer open, and one refused because fields are still missing shows them. A `payment-failed` event of the Adyen form whose payment the API refused carries that refusal as `apiError`, next to the unchanged `error`. Failures are logged as `CHECKOUT_SESSION_LOAD_FAILED` and `CHECKOUT_SESSION_UPDATE_FAILED` (error), and `CHECKOUT_SESSION_UPDATE_REFUSED`, `CHECKOUT_SESSION_EDIT_NOT_APPLIED`, `CHECKOUT_SESSION_SEVERAL_INVOICES` and `CHECKOUT_SESSION_COMPLETION_CHECK_FAILED` (warning).
- The `portal-unavailable` slot of an entry receives `{ ending }`: why the link can no longer be used and, for a checkout session, its status.

- A `shipping-address-form` component (`@solvimon/solvimon-web/components/shipping-address-form`, `<solvimon-shipping-address-form>`) adds a shipping address for the customer, or edits the one given as `configuration.shippingAddressId`. It is the form the customer overview's shipping addresses modal uses. Once the address is stored it sends `solvimon-shipping-address-saved`, with `detail: { componentName, shippingAddressId }`. An edit is stored as a new address that replaces the old one, so `shippingAddressId` is the new address's id. Saving again changes the address just stored rather than adding another. An id the customer has no address for shows a message instead of the form.
- The subscription card on the customer overview now leads with a **Manage** button, which asks the host for the subscription management flow through the existing `manage-subscription` action. It is on by default and can be turned off per block with `showManageButton`. `showViewDetailsButton` now defaults to `false`: the card leads with Manage, and the details button is opt-in.
- The manage subscription screen now also moves a subscription between plans. Where the plan it runs on belongs to an `ACTIVE` pricing plan group, the screen offers that group's plans above what the plan itself can be customised with, cheapest first, with the current one marked. The group owns the timing and the screen says it on each option — a move that starts right away, or one that starts at the next billing period — and a transition the merchant has closed off (`NOT_ALLOWED`) is not offered at all. The group is read from `GET /portal/pricing-plan-subscriptions/{id}/pricing-plan-group`, expanded so each member carries its plan; a subscription whose plan is in no group answers 404, which the screen reads as nothing to offer rather than as a failure. Picking another plan commits through `POST /portal/pricing-plan-subscriptions/{id}/change-plan` with the target plan and nothing else, so the group's own timing decides when the move lands; keeping the current plan still starts a new schedule with the pricings that are enabled, exactly as before. A plan that belongs to no group, or whose group is not active, renders the screen as it did. The aside says when the move takes effect and prices it in the order summary through `POST /portal/invoices/change-plan/preview`, sent the same target plan with the subscription: the invoice raised where the new plan starts, settling the plan being left. As with a change on the current plan, the move can only be committed once that price has loaded. The submit button reads **Upgrade plan** for a plan higher in the group and **Downgrade plan** for a lower one. With the current plan selected it reads **Your current plan** until a pricing on it is changed, and **Update subscription** after that. A preview that fails logs `INVOICE_PREVIEW_FAILED` with `preview: PLAN_CHANGE`, a move that fails logs `SUBSCRIPTION_PLAN_CHANGE_FAILED`, and a group that cannot be loaded logs `PRICING_PLAN_GROUP_LOAD_FAILED`; the screen then still offers what the plan itself can be customised with, or says it could not load the subscription when there is nothing else.
- The manage subscription screen offers **Cancel subscription** next to its title, and **Renew subscription** while a cancellation has yet to take effect. Both are confirmed in the cancellation modal the subscription details screen uses, dated in the customer's timezone, and the screen reloads the subscription and confirms the change once it is made, with the subscription details screen's own messages (`subscription_details.cancel_button.label`, `renew_button.label`, `cancel_success` and `renew_success`). A reload that fails keeps the subscription on screen and logs `SUBSCRIPTION_LOAD_FAILED`. The modal, and the customer it is dated for, are loaded only once the customer asks to cancel or renew.

### Changed

- A charge to a stored payment method that the gateway declines (`400` or `422`) is logged as a `REQUEST_FAILED` warning. The pay-invoice screen still logs the failed payment as a `PAYMENT_AUTHORIZATION_FAILED` error.
- The Adyen form's `PAYMENT_INTEGRATION_NOT_RENDERABLE` warning carries `offeredPaymentMethodTypes`: the payment method types the API offered for the acceptor, such as `applepay`, which shows whether it offered none or only ones the drop-in leaves out.
- The checkout's `RECURRING_AMOUNT_UNRESOLVED` warning carries `unattributedGroupTypes`: the types of the invoice groups it could not place on the recurring or one-off side, such as `DISCOUNT`.
- The checkout's order summary names its products in semibold and shows each line's amount in the lighter, subtle colour. The subtotal and the totals keep their colour.
- A payment method's Default chip sits right after its name, such as the card number, in the brand colour, instead of on a line of its own below it. This needs `@solvimon/solvimon-ui` 1.28.1, whose `PaymentMethod` draws it so.
- The blocks beside the main content are 24px apart instead of 16px, on the customer overview and the other screens with a side column.
- Saved payment methods are listed 4px apart instead of 16px, on the customer overview, in its payment methods modal and on payment methods management.
- The customer overview manages the customer's payment methods in a modal (`.sv-payment-methods-modal`), built like the top-up modals, instead of sending the `view-all-payment-methods` and `add-payment-method` action requests. Its View all button is now Manage (`.sv-payment-methods__manage`), like the shipping addresses block's, and opens it on the list, where a method is set as the default, deleted, or added; Add payment method opens it on adding one. The block reloads once a method is stored, set as default or deleted. When the customer's payment method options are empty, the block says no online payment methods are available and neither the block nor the modal offers to add one. Without any payment methods, the block leaves out Manage and says "You don't have any payment methods yet, add a payment method.", where the link opens the modal on adding one; it has no add button. When the customer has more methods than the block shows, a Show all payment methods text link below it (`.sv-payment-methods__show-more`), aligned right, opens the modal on the list. The block's cards no longer have a menu: setting the default and deleting are done in the modal. In the modal, adding a method is a text link below the list, Add a new payment method, with a plus in front, rather than a button. Without any payment methods, the modal says so above that link. Adding a method from the overview opens the modal once its payment form's code (and, for Adyen, the Adyen SDK) has loaded, so it no longer grows as the form arrives; opened on the list, the form loads meanwhile. The modal reuses the options the overview looked up rather than asking again. The overview lists the default method first when it loads, and keeps that order when the methods reload after a change in the modal, with a method added since last. The `customer-payment-methods` component on its own still sends the action requests.

- `billing-information-form` uses the checkout's billing address and company fields. The address fields follow the customer's country, the postal code is checked against the country's format, and a company's EU VAT number can be checked with VIES, as in the checkout. The country moved from the contact details to the address, and optional fields say so. Individuals still edit their first and last name there.

- The customer overview edits the billing information in a modal (`.sv-billing-information-modal`) instead of sending the `edit-billing-information` action request, and shows the stored details once they are saved. The `billing-information` component on its own still sends the action request.

- A customer without a billing address (no first address line, a country alone included) is offered "Add billing address" instead of "Edit" in the billing information block, and the modal says it adds one. Until there is an address, the billing information form shows the checkout's company toggle, so the customer saves it as a person or as a company. Once there is one, the type stays as it is.

- The address fields stack postal code, city and state one under the other while the fields themselves are narrower than 24rem, as in a phone-width form; wider, they stay side by side. The checkout, the billing information form and the shipping address form share these fields.

- Every modal fills the screen on a viewport narrower than 768px, without a backdrop and with its buttons at the bottom: billing information, shipping addresses, on-demand orders, top-ups and automatic top-ups, deleting a payment method, cancelling a subscription and turning off automatic top-up. From 768px up they are as before. This needs `@solvimon/solvimon-ui` 1.28.0, whose `Modal` takes `fullScreenOnMobile`.

- When pay-invoice fails to charge a stored payment method, its `PAYMENT_AUTHORIZATION_FAILED` log entry also lists the invoice's payment acceptors (`invoicePaymentAcceptorIds`) and those its payment method options offered (`offeredPaymentAcceptorIds`), so a refused acceptor can be traced to the one that does not match.

- The checkout's order summary lists all its lines in one card (`.sv-order-summary__lines`) instead of a card per product, each discount still under the product it is on, and its amounts in medium-weight tabular figures so they line up. The totals below it use tabular figures too, with their amounts in medium weight and the total due in semibold. This needs `@solvimon/solvimon-ui` 1.27.1, whose `InvoicePreview` draws them so.

- While a change to the order is priced again, the checkout's order summary blurs the invoice, fading the blur in and out in 200 ms (no animation when the system asks for reduced motion), and shows a small spinner next to its title (`.sv-order-summary__updating`, announced to screen readers), so it is clear the total will update. Both the checkout and the checkout-session screen show it, from the moment the customer changes the order (seats, units, add-ons, billing period or the details that set the tax) until the new price is in.

- `LogEntry.code` keeps the known codes visible to an editor: it is `ErrorCode | WarnCode | (string & Record<never, never>)` instead of `ErrorCode | WarnCode | string`, which TypeScript collapsed to `string`. Ad-hoc codes are still accepted.

- **Breaking:** element options follow one naming scheme, `show*` for what an element shows, before 1.0 freezes them:
    - `invoice` and `invoice-header`: `enableDownloadButton` is `showDownloadButton`, `enableCustomerBillingInformation` is `showCustomerBillingInformation` and `enablePaymentAttempts` is `showPaymentAttempts`.
    - Subscription details: `canViewCreatedInvoice` is `showViewInvoiceButton`.
    - `payment-method-form` takes `countryCode` in its `configuration`, typed `CountryCode`, like the checkout, instead of as a property of its own.
    - `payment-method-form` chooses what it does with `mode: 'setup' | 'payment'` instead of `variant: 'TOKENIZE' | 'AUTHORIZE'`, the gateway's terms for the same thing. `'setup'` saves a method and stays the default. `'payment'` pays an invoice and takes its `invoiceId` and `amount`; the form builds the payment's `context` from the invoice, so that option is gone. Without an `invoiceId` and `amount` it renders nothing and logs `MISSING_REQUIRED_PROPERTIES`, as other elements do for a missing id, rather than taking a payment for no invoice. A payment now names the customer, as pay-invoice's does, so a card the customer saves while paying is stored for them.
    - Subscription management's `configuration.enabledPricingId`, the pricing the customer came to change, is `currentPricingId`, and so is the field of the `manage-subscription` action request that carries it. It shared its name with the checkout's `enabledPricingIds`, which are the pricings a checkout starts with.
    - `customer-overview` has a configuration of its own, `{ paymentMethods }`. The options it took before, `maxItems`, `showViewAllButton` and `showAddButton`, only ever applied to its payment methods block, and now go under `configuration.paymentMethods`.
    - The top-up modal's styling hooks are `sv-top-up-modal__*` instead of `sv-topup-modal__*`, like the `sv-top-up-*` hooks around them.
    - Every option in a `configuration` says what it does and what it defaults to.

- **Breaking:** an element tells the host about a result with an event, like everything else it reports, instead of a callback in `configuration`. `configuration.onPaymentSuccess` of the checkout and pay-invoice is replaced by the `solvimon-payment-succeeded` event, with `detail: { componentName, subscriptionId?, invoiceId? }`, and `configuration.onInvoiceCreated` of subscription details by `solvimon-invoice-created`, with the same `{ invoiceId, paymentStatus }` as its `detail`. `payment-method-form` now says when it is done, which it did not before: `solvimon-payment-method-added`, with `detail: { componentName }`, once it stored a method, or `solvimon-payment-succeeded` in `payment` mode. `payment-methods-management` and the add-method step of an on-demand order, a top-up or an auto top-up send `solvimon-payment-method-added` too. `componentName` tells which element the customer paid or stored the method in, since a nested element's event reaches a listener as if the outer element sent it. `solvimon-payment-succeeded` is the one cancelable event: a checkout host that supplied `onPaymentSuccess` to navigate itself calls `event.preventDefault()` instead, which keeps the customer from being sent to the success URL set in Solvimon Desk.

- **Breaking:** every event an element dispatches carries the `solvimon-` prefix and bubbles across the shadow root, so one listener on a container hears every element in it, and none collides with the platform's events or another library's: `solvimon-error` (was `error`), `solvimon-ready` (was `ready`), `solvimon-log` (was `log`) and `solvimon-action-request` (was `action-request`). None is cancelable any more, since none has a default action to cancel.
- **Breaking:** `solvimon-error`'s `detail` is `{ error, code, componentName, reference }`, the same facts as its `log` entry, typed as `SolvimonErrorEvent`; the `error` event's `detail` was an array holding the `Error`. The checkout dispatches `solvimon-ready` once, when its subscription and first price have loaded, instead of on mount and again each time its payment form became ready.
- The SDK's events are added to TypeScript's `HTMLElementEventMap` and `DocumentEventMap` when anything is imported from `@solvimon/solvimon-web/core`, so `addEventListener('solvimon-error', …)` knows its `detail` without a cast. `SolvimonEventMap` lists them.
- **Breaking:** the `navigate-to-customer-overview` action request is `view-customer-overview`, like the other `view-*` actions, and its detail type `ActionRequestDetailViewCustomerOverview`. `RequestActionEvent` is renamed `ActionRequestEvent`, after the event. `ActionRequestDetailBase` is gone, with the `entity`, `href` and `meta` fields no action ever set, so `detail.action` is only the union of action names.
- **Breaking:** `branding` is typed as the SDK's own `SolvimonBranding`, `{ colors?: { primary?, secondary? }, emblem?: { public_url? } }`, exported from `@solvimon/solvimon-web/core` and the package root. The platform branding the API returns still fits it, `null` for an unset colour or emblem URL included, so it can be passed on as it is; an emblem no longer needs a `content_type` and `file_name`, which nothing read.
- **Breaking:** the branding emblem is the one avatar source. The checkout and a subscription's details show `branding.emblem.public_url`, and their `configuration.avatar` is gone. Subscription details used to ignore the emblem. A host that set `configuration.avatar` sets the emblem instead.
- While the express payment methods load, the checkout draws one placeholder button for Apple Pay instead of two.
- `SubscriptionManagement` is titled "Manage subscription" whichever group it changes. It named the group being changed, as in "Manage Credit packs", which no longer fits a screen that also moves the subscription between plans and cancels it. The message id `subscription_management.title` takes no `{subject}` any more, and `subscription_management.title.default_subject` is gone; a `messages` override for either should be updated.
- The cancellation modal no longer marks the subscription's payment method as the customer's default; whether it is has no bearing on cancelling or renewing.
- `SubscriptionManagement` offers every stored payment method the API can charge a change to — active, of the subscription's customer, and not prepaid or of an unknown type — and opens on the subscription's own. The API charges a change to the subscription's own method, so picking another one links it to the subscription through `POST /portal/pricing-plan-subscriptions/{id}/update-payment-method` just before the change is committed; it then pays what the subscription is billed from then on too. A link that fails commits nothing, shows the update error and logs `SUBSCRIPTION_PAYMENT_METHOD_UPDATE_FAILED`. **Add payment method** opens a modal that stores a new method, offering only the ways the subscription accepts, and the stored method is selected once the list reloads; a subscription that accepts none is not offered the button. When the method is linked but the change itself then fails, the subscription is reloaded, so the screen shows it is paid with the new method. A subscription without a method the API can charge is no longer stuck on a message to contact support: it can add one. A card that has expired is not offered; when it is the one the subscription is paid with, a note under the choice says so and asks the customer to pick another method or add a new one. Previously the screen offered only the subscription's own method, with no way to add one.
- On `SubscriptionManagement`, each plan shows the merchant's emblem from the branding, and the plan the subscription runs on is marked **Current plan**. The order summary opens with the plan the subscription runs on once the change is committed and the emblem, followed by when a plan change takes effect and the totals; it no longer lists every product. The payment methods are labelled **Saved payment methods**.

### Removed

- **Breaking:** `validateOnSubmit`, `forceStorePaymentMethod` and `selectedOption` from the `configuration` of `payment-method-form`. They were internals of its payment form that no caller set: a host could not supply the first, and the third took any string. In `payment` mode the card form now always offers its own "save" checkbox, which `forceStorePaymentMethod` used to hide while storing the card regardless; in `setup` mode nothing changes.

- **Breaking:** the element properties `allowedPortalTypes`, `primaryColor`, `secondaryColor` and `isShadowRoot`. Every element declared them, carried over from its internal providers, but none read them: each element fixes the portal types it accepts, and takes its colours from `branding.colors`. Setting one did nothing and still does nothing; it is just no longer a property of the element.
- **Breaking:** public surface that nothing used, so it is not frozen into 1.0:
    - The error codes `EXPRESS_CHECKOUT_GOOGLE_PAY_ERROR` and `EXPRESS_CHECKOUT_PAYPAL_ERROR`, and the warning code `APPLE_PAY_ACTION_REQUIRED`, from `ErrorCode` and `WarnCode`. None was emitted: Apple Pay is the only express payment method. A `switch` with a case for one of them needs that case removed. Google Pay and PayPal are still offered in the payment form.
    - `configuration.maxItems` of `subscriptions-list`, which the list never read. The `maxItems` of `customer-payment-methods` and `customer-overview` is unchanged.
    - The `@solvimon/solvimon-web/core/action-request-types` subpath. Import `ActionRequestDetail`, `RequestActionEvent` and each action's own detail type, such as `ActionRequestDetailPayInvoice`, from `@solvimon/solvimon-web/core`, which now exports them all.

### Fixed

- A `REQUEST_FAILED` entry's `fingerprint` names the endpoint with `:id` in place of the ids in its path, such as `/v1/portal/invoices/:id`, so the failures of one endpoint group as one issue rather than one per invoice or subscription. `path` still carries the ids.
- The Adyen form logs a refused payment or tokenization (`PAYMENT_AUTHORIZATION_FAILED`, `TOKENIZATION_FAILED`) without an `error`, with the payment's `paymentStatus` and `paymentResult` in its context. It passed the API's response as the error, which a host's error reporter took for a thrown exception.
- A refused Adyen payment is logged once. The drop-in's own report of it (`ADYEN_PAYMENT_FAILED`) followed as a second error; it is now logged only for a failure the form has not logged yet, such as one after a 3-D Secure challenge, and without an `error`.
- Adding a payment method shows each payment integration once. A customer whose billing entity has several payment acceptors on one integration saw its payment methods listed once per acceptor, with the same method selected in each list; the first acceptor now stores it. A payment, in the checkout or pay-invoice, still lists every acceptor it is offered.
- An element that cannot load says so instead of staying empty or showing a skeleton for good:
    - A portal link identity refuses shows the element's "no longer available" notice, as an expired or revoked one does. When identity does not answer, or answers with a 5xx, the element offers to try again, as it already did for a `SIGNED_TOKEN` link, and logs `PORTAL_TOKEN_UNAVAILABLE` instead of `INVALID_TOKEN`.
    - The checkout shows "Checkout not available" when its subscription cannot be loaded, and offers "Try again" in the order summary when its first price cannot be, instead of waiting for the customer to change a field.
    - Billing information, payment methods management and the customer overview's billing block say the data could not be loaded when the customer cannot be, instead of showing an empty card or nothing.

- A Stripe card payment is submitted once, however often it is set off while one is out. Pressing Pay twice, or Enter in the card field and then Pay, could send a second confirmation token and authorize the payment twice.
- The README's table of log codes describes `PORTAL_TYPE_NOT_ALLOWED`, which it listed as reserved and not emitted. It is logged when an element is given a portal object meant for another element.

- The README says to use `SIGNED_TOKEN` portal objects on a page outside `solvimon.com`: Safari blocks the identity cookie an identity-token portal object renews its session with there, so the session ends once its first token expires.
- An icon inside a button is no longer the target of a click, its button is. WebKit hit-tested an icon's SVG `<use>` inside an element as the element itself, so the end-to-end tests could not click a card's "⋯" menu in WebKit. Customers in Safari were not affected: the click reached the button.

- For a pricing plan priced in more than one currency, the checkout creates the subscription in the currency it showed and charged. The price and the amount paid followed the customer's country, but the subscription was created in the currency of the subscription the checkout link was made from, so a customer in the Netherlands could pay in euros and then be billed in US dollars. The seats on offer now follow the same currency, which on a shipped order is the destination country's, as the price already was.
- pay-invoice reloads the invoice when a charge to a stored payment method is turned down, so an invoice that was paid elsewhere in the meantime shows as paid instead of as a failed payment.
- `SubscriptionManagement` finds the group of a pricing customized for the subscription, so it says the subscription has custom pricing instead of that there is nothing to change.

## [0.1.0-alpha.30] - 2026-11-06

### Added

- An add-on in the checkout's **Customize plan** block that has per-seat or one-off flat items, on its own or in a pick-any group, is bought in a quantity. **Add to subscription** puts it in the order at the plan's default for what it counts, for the currency and billing period on offer (`default_seats_value` / `default_units`, or else 1), and turns into a seats input that does not go below that default. Pressing minus at the default takes the add-on out of the order again and brings back the button; a lower number typed into the input is not applied, and falls back to the default on blur. An add-on with per-seat items counts its seats, and a one-off flat item next to them is bought in its own default units. The quantity is sent as the add-on's `seats_values` or `units` for the prices on offer only, in the invoice preview and in `/init`, so the subscription is created with it; it moves to the new prices when the country or billing period changes, and survives a reload of the form. An add-on in the order without a quantity, such as one the host preselects, starts at its default. An add-on the order already gives seats or units of its own keeps the plan's steppers, which do not go below the order's quantity, and add-ons in a pick-at-most-one group and those without such items stay a toggle. This needs `@solvimon/solvimon-ui` 1.24.1, the first release whose `StepInput` takes `removable`.

### Changed

- **Breaking:** the Vue peer dependency is `^3.5.0` instead of `>=3.5.0`, so it no longer accepts Vue 4 or a later major, which the SDK has not been built or tested against. Hosts on Vue 3.5 or a later 3.x are unaffected. The README now says that Vue is a peer dependency.
- **Breaking:** `createSolvimonCore` requires an `environment` in its configuration, and can no longer be called without one. An element without an environment renders nothing, so `createSolvimonCore()` compiled and then left the container empty. Pass `'TEST'` or `'LIVE'`. JavaScript hosts are unaffected: the element still logs `MISSING_REQUIRED_PROPERTIES` when it has none.
- New alpha versions are published under the npm `next` tag instead of `latest`, so install them with `npm install @solvimon/solvimon-web@next` or by their exact version. `latest` stays on `0.1.0-alpha.29` until the first stable version, which will be published under `latest`.
- **Breaking:** `createScreen` and `createComponent` return an instance, `SolvimonMountInstance`, instead of a function. Unmount with `instance.unmount()`; `const unmount = core.createScreen(…)` becomes `const { unmount } = core.createScreen(…)`. `unmount` behaves as before: it removes the element, or cancels the mount if the element has not loaded yet. An object can gain members later, such as one to change the configuration after mounting, without another breaking change.

### Fixed

- An add-on with several items lists each of them, by name, under its title in the checkout's **Customize plan** block, where only its first item was shown. A one-off flat item reads **€400.00 per unit, one-time**, where it read as charged every month.
- The checkout runs the host's `configuration.onPaymentSuccess` after a successful payment, in place of the redirect configured in Solvimon Desk, and shows the host's `configuration.avatar` in the order summary, falling back to the branding emblem. The element used to drop both, so the customer was always redirected and the emblem always shown.
- A wallet top-up or a subscription change whose request gets no clear answer, such as a network failure, a timeout or a 5xx, may still have gone through, and with it a charge. It used to say "Please try again" and offer the button again, so the customer could be charged twice. It now says the top-up or change may still go through and to check the wallet balance or the subscription first, and does not offer it again: the top-up modal until it is opened again, and closing it reloads the wallet balance, the manage subscription screen until it is reloaded. A request the API refuses still asks the customer to try again. The new messages are `topup_modal.error.charge_unconfirmed` and `subscription_management.update_unconfirmed`.

## [0.1.0-alpha.29] - 2026-11-03

### Added

- `PayInvoice` shows the invoice in an **Invoice summary** laid out like the checkout's order summary, in place of the invoice details: a card with the invoice number and its due date, then the products grouped as the checkout groups them, and the totals. The total reads **Total**, and an invoice paid in part also shows what is **Already paid** and the **Amount due**. The checkout's order summary and this one share `OrderSummaryInvoice`.
- `PayInvoice` offers the customer's stored payment methods under **Your payment methods**, above an **or** and the form to pay with a new one, which is now titled **Pay with a new payment method**. Only active methods stored on a gateway the invoice can be paid through are listed, and no card whose expiry month has passed (the API still returns those as `ACTIVE`), the default one first as `GET /portal/payment-methods` sorts them with `order_by=default&order_direction=desc`, and the default one, or else the first one listed, is selected, so paying is one click on **Pay €… with Visa •••• 4242**. Paying with it charges the method through `POST /portal/payments/authorize` with its `payment_method_id` and the invoice as context, without a gateway form or return URL. A charge the gateway declines says so and leaves both the stored methods and the form on offer; one whose answer never arrives, and may still go through, replaces the stored methods and the form with the card that says the payment is not confirmed yet, so nothing is left to pay with twice. Picking a method in the form takes over from the stored one. Without stored methods the screen is as before. Failures are logged as `PAYMENT_AUTHORIZATION_FAILED`. Under the pay button the screen now says how payments are secured, with the same line as the checkout (`SecurePaymentsKPI`).
- French: elements render in French for the `fr-FR` locale. This includes the labels drawn by `@solvimon/solvimon-ui` components, such as the invoice, the country select and the payment method cards.
- An element accepts a portal object whose `authentication` is `SIGNED_TOKEN`, which carries a handle in `token` instead of a portal token. The element exchanges the handle at `POST /v1/portal/token` for a token that lasts as long as the link, with no refresh, and exchanges it again once when the API rejects that token. The handle is returned only when the portal URL is created, so pass on the `token` from the create response. Portal objects that sign in through identity work as before.
- A link that has expired, was revoked or whose checkout session has closed shows the element's "no longer available" notice, and logs `PORTAL_URL_EXPIRED` or `PORTAL_URL_REVOKED` (error), or `CHECKOUT_SESSION_CLOSED` (warning, with the session's `status` in `context`). When the API cannot verify the link, the exchange is retried a few times before the element logs `PORTAL_TOKEN_UNAVAILABLE` (error) and offers a "Try again" button (`sv-portal-unverified`). These are new members of the exported `ErrorCode` and `WarnCode` unions.
- A host that already exchanged the handle can pass the response it got, as it is, as `portalToken`, on the element or in `createScreen` / `createComponent`, and the element signs in with it instead of exchanging the handle again. When the API rejects that token, the element exchanges the handle. It is an object, so the token never becomes an HTML attribute of the element.
- A failed API call's `ApiError` carries the API's own error code as `errorCode`, and for a closed checkout session link its status as `checkoutSessionStatus`.
- The customer overview can show a **Shipping addresses** block below the billing information, for a customer with a subscription, of any status, that ships to a shipping address (`default_shipping_address_id`). To find out, the overview first looks at the active subscriptions it loads anyway, and otherwise reads the customer's subscriptions of every status from `GET /portal/pricing-plan-subscriptions` page by page, without holding up the rest of the screen; only for such a customer are the addresses loaded and the block's code downloaded. It lists up to three of the customer's addresses in one card, the default first and marked **Default**, each with a menu to **Edit** or **Delete** it; with none it says **No shipping addresses yet**, with an **Add shipping address** link that opens the modal on the form. **Manage** opens a modal with every address and the same menu, and **Add shipping address** at the bottom. Adding or editing slides to a form with the checkout's shipping fields (the country just above the address lines, below the recipient), a new address starting on the customer's country and name and an edited one on what is stored. An organization is asked for the company name it ships under, starting on its legal name. Edit and Delete from the block's menu open the modal on that step and close it once done. The addresses come from `GET /portal/shipping-addresses`, and only `ACTIVE` ones are shown; adding one is `POST /portal/shipping-addresses` with `status: 'ACTIVE'`, so it is listed straight away (the portal cannot activate a draft afterwards), an active address cannot be changed, so saving an edit stores it as a new active address and then retires the old one through `deprecate`; saving again after a failure carries on from where it stopped, with any correction made since saved onto the new address, and deleting retires it through `POST /portal/shipping-addresses/{id}/deprecate`. Failures are logged as `SHIPPED_SUBSCRIPTIONS_LOAD_FAILED` (the block is then left out), `SHIPPING_ADDRESSES_LOAD_FAILED`, `SHIPPING_ADDRESS_SAVE_FAILED` and `SHIPPING_ADDRESS_DELETE_FAILED`. The modal and the form are loaded only once the customer opens them.

### Changed

- A discount on one product is listed right under that product in the checkout's order summary, in the same card, as the chip Desk marks an invoice line's discount with (`InvoicePricingClauseChip`, from `@solvimon/solvimon-ui` 1.23.2), which says what is taken off in place of its name (**↘ 100% discount**, **↘ €10.00 discount**); a discount line that says neither keeps its name, and under the same heading when the summary splits recurring and one-time charges. A discount is a `DISCOUNT` group or a group of `DISCOUNT` lines, the shape a preview sends a pricing's discount in, and is matched to the product's lines by pricing item config, or else by product. A discount on no one product, such as an invoice-wide one or one that covers several products, is still listed last.
- The products in the checkout's order summary each sit in a card of their own, spaced apart like the summary's other cards; they touched before.
- Every element downloads about 8 kB (gzip) less when it mounts: the icon sprite it fetches holds only the 55 icons the SDK can show, out of the 121 in `@solvimon/solvimon-ui`.
- Every screen and component downloads about 1.5 kB (gzip) less up front: the stylesheet they share no longer carries the classes of `@solvimon/solvimon-ui` components that no element renders, such as its editor and PDF components.
- The checkout screen shows the terms and conditions in the order summary column, centred under the secure payments line next to the pay button, instead of in a footer below both columns.
- `ContentWithAsideLayout` no longer takes a `footer` slot; the checkout terms were its only content.
- `@solvimon/solvimon-ui` is 1.23.2 and `@solvimon/solvimon-types` 1.10.0. Tab now moves through the fields of a modal instead of jumping back to its close button.
- The buttons in the customer overview's section headers (**View all**, **Edit** and **Manage**) are extra small, a step down from small.
- Screens and components with a tooltip, a dropdown or a select download about 8 kB (gzip) less up front. The code that positions those popups loads the first time one opens, starting as soon as the pointer or focus reaches what opens it.
- Every screen and component downloads about 4.5 kB (gzip) less up front: the English labels of `@solvimon/solvimon-ui` components come with the components that show them, instead of all of them with every element. The labels themselves are unchanged.
- Every screen and component downloads about 2.7 kB (gzip) less up front: the styles of `@solvimon/solvimon-ui` components are minified, and no longer include a second copy of each rule or the styles of its editor, which no element renders. The elements look the same.

### Fixed

- An expired card is no longer offered to pay with when ordering on-demand items, topping up, setting up an automatic top-up or managing a subscription, as on the pay invoice screen. The API keeps such a card `ACTIVE`, so it was offered, and could be preselected as the default, only for the charge to be declined. A card counts as expired from the first day of the month after its expiry month, in UTC. When the subscription's own card has expired, managing it says so and asks the customer to replace the card, in place of asking them to contact support. The payment methods management screen and the customer overview still list an expired card, so the customer can replace or remove it.
- Topping up and setting up an automatic top-up no longer offer a payment method that is not `ACTIVE`, such as one still being set up, as the other screens that charge a stored method already did.
- The checkout description and an enabled pricing's price name the billing period in the element's language, "per dag" in Dutch rather than "per day".
- The **My subscription** and **Payment method** blocks on the customer overview were a darker gray than the billing information next to them: their title wrapper laid its own translucent gray under the cards. They now have the same single gray background.

## [0.1.0-alpha.28] - 2026-10-21

### Added

- A payment whose outcome is not known yet is no longer reported as failed. A bank debit such as SEPA that is still processing, an authorization answered with a pending payment, and a payment call that got no answer or failed with a 5xx used to show "Payment failed" with a "Try again" button, so a customer whose payment was on its way could pay a second time. The customer is now told the payment may still go through and not to pay again, with no retry, and checkout and the pay invoice screen keep the pay button and the express payment methods off. It is logged as `PAYMENT_OUTCOME_UNCONFIRMED` (warning), and a `payment-failed` event for it carries that code instead of `AUTHORIZATION_FAILED`. Only a call the API turned down (a 4xx) still counts as a failed payment.
- When checkout cannot keep its form for a payment redirect, for example because session storage throws, it logs `CHECKOUT_FORM_STATE_NOT_SAVED` as a warning and the pay button no longer stays pending.
- An element that is missing `environment`, `portalObject` or the id its `configuration` needs (`invoiceId` for `invoice`, `invoice-header`, `invoice-details`, `payment-history` and `pay-invoice`; `subscriptionId` for `subscription-details`, `subscription-schedules` and `subscription-management`) renders nothing until they are set, and logs `MISSING_REQUIRED_PROPERTIES` as a warning, with the missing names in `context.missing`, if they are still missing just after it mounts.
- The invoices list marks a credit note with a "Credit note" chip where an unpaid invoice shows its Pay button, and a voided invoice, should one be listed, with a "Void" chip.
- The invoices list says so when its invoices, or the next batch of them, fail to load (`sv-invoices-list__error`); "Load more" stays to try again. The invoice, invoice header, invoice details and payment history components say so too when their invoice fails to load, instead of rendering nothing.
- `UNSUPPORTED_LOCALE` (warning) is logged when an element is given a locale the SDK has no translations for, such as `nl` or `en-GB`; the element renders in `en-US` as before. `PORTAL_TYPE_NOT_ALLOWED` (error) is logged when an element is given a portal object of a type it does not accept. Both are new members of the exported `WarnCode` and `ErrorCode` unions, so a `switch` over them that must be exhaustive needs a case for each.
- The README documents the `action-request` event, its actions, and which properties an element follows after it has mounted.
- The payment methods screen's "Your payment methods", "Add payment method" and "Cancel" are translated, under the message ids `screens.payment_method_management.list_title`, `screens.payment_method_management.add_button` and `screens.payment_method_management.cancel_button`. The pay button names card payments under `pay_button.payment_method.card` ("Credit Card"). A `messages` override can replace any of them.
- The checkout collects a shipping address for orders that are shipped. The portal says whether an order is — `use_shipping_addresses` on the checkout page's portal url — and the form then asks, under "Shipping information", for the email and the shipping address (the destination country first, then who receives the parcel — a first and last name, or a contact person on a company purchase — where it goes, and a phone number the carrier can reach the recipient on), and for the billing address in a section of its own, behind a "Billing address is the same as shipping address" checkbox that is ticked to begin with. While it is ticked, the billing address follows the shipping one; unticking it asks for a separate billing address. The invoice preview and its tax are priced at the shipping address either way, while the customer the order is placed against keeps the billing address, and its billing country decides whether a VAT number counts. A paid shipped order shows the address it ships to. The shipping address follows the destination country, from Google's address data (the data Chrome autofill uses): it shows only the fields the country uses, so there is no postal code for Hong Kong, and requires what the country requires, such as a state in the US and Canada. A postal code has to match the country's format and is sent in capitals, and a phone number needs 7 to 15 digits. A person's last name and the phone number are always required, and the order cannot be paid for until the address is complete. Every text field carries an `autocomplete` hint, so a browser can fill in both addresses; the country selects do not take one yet. The country data is loaded only on a checkout that ships. The payment sends it as `shipping_address_details` in the authorization context, and the API links it to the subscription the checkout creates. A checkout without the setting asks for a billing address alone, as before, apart from the placeholders and spacing below.

### Changed

- The checkout's toggles are one size smaller (`sm`), and its pay button is `md` (40px) instead of `lg` (48px).
- The checkout form's placeholders lose their trailing "...", the billing country select says "Billing country" until one is picked, and its fields sit 8px apart and its sections 16px apart.
- Moved to `@solvimon/solvimon-ui` 1.19.0, for its phone number input and fields that keep their label for screen readers only.
- Browsers can autofill the checkout form and the billing information form. Their fields used to be marked `autocomplete="off"`, the default of the UI's inputs; the email, name, company name and address fields now carry the matching `autocomplete` hint, with `billing` and `shipping` keeping the two addresses apart. The VAT number stays off. The country still has to be picked by hand, because the country select does not take a hint yet.
- An element shown in `en-US` no longer downloads any translations before it renders. Its messages are the defaults already in the bundle, so it renders, and starts its requests, one network round-trip sooner, and downloads about 11 KB (gzip) less. Other locales load as before.
- `@adyen/adyen-web` is no longer a dependency, so installing the package no longer installs it, `preact` and Adyen's type packages, about 19 MB. The SDK has always used its own bundled copy of Adyen; the installed one only supplied two type names to the published declarations, which now carry them. A host that uses Adyen itself has to depend on it directly.
- Installing the package no longer installs `vite-bundle-visualizer` and the 29 packages it depends on. It was declared as an optional dependency, which npm installs for every consumer, although only this repository's `analyze` script uses it.
- Moved to `@solvimon/solvimon-ui` 1.14.3. It no longer bundles its own copy of Vuelidate, so the forms use the `@vuelidate/core` the SDK already depends on.
- A promotion code the API turns down, such as one that does not exist, is a customer's mistake rather than an SDK failure. It is now logged as `PROMOTION_CODE_REJECTED` (warning) instead of `PROMOTION_CODE_APPLY_FAILED` (error), and the invoice preview request it failed logs `REQUEST_FAILED` as a warning instead of an error. `PROMOTION_CODE_REJECTED` is a new member of the exported `WarnCode` union.
- `STRIPE_REDIRECT_RETURN_FAILED` is now also logged when the payment a Stripe redirect returned from cannot be retrieved from Stripe.
- The SDK takes the payment redirect parameters out of the page address once it has handled a return, with `history.replaceState`: `payment_acceptor_id`, `redirectResult`, `redirect_status`, `payment_intent`, `payment_intent_client_secret`, `setup_intent` and `setup_intent_client_secret`. An Adyen return is cleared right away, a Stripe one once Stripe has answered. A host that reads these parameters must do so before the SDK's screen or component mounts.
- A Stripe error passed to `onLog`, written to the console or carried by `payment-failed` now holds only its `code`, `type` and `message`. It used to be passed on whole, and could carry the payment or setup intent with its client secret.
- `INVALID_EMAIL` no longer includes the rejected email address in its message, which now reads `invalid email provided`. The email the host passes to checkout is checked with the same rule as the email field, so an address the field would reject, such as one with an underscore in its domain, is dropped and reported as well.
- `SubscriptionManagement` offers only the subscription's own payment method, which is the one the API charges a change to, and no longer offers to add one. It used to let the customer pick or add any method and then charge the subscription's method regardless. The method is only offered while the API accepts it: active, of the subscription's customer, and not prepaid or of an unknown type. A subscription without such a method says so, the disabled Update button points at that message, and it cannot be changed.
- `SubscriptionManagement` no longer changes a subscription that has pricing customized for it, and says to contact support instead. A new schedule carries none of the customizations, so any change, to whichever group, dropped them, and moving off a customized pricing could not be priced. `SubscriptionDetails` still lists such a pricing under Upgrades at its customized price, but offers no Upgrade action while the schedule has customized pricing.
- The `manage-subscription` action request carries `data.enabledPricingId` when the customer chose Upgrade on a pricing in `SubscriptionDetails`. Pass it to `SubscriptionManagement` as `configuration.enabledPricingId` to open on that pricing's group.
- The billing information block's Edit button has a message id of its own, `customer_overview.billing_information_block.edit_button_label`. It used `customer_overview.billing_information_block.view_all_payment_methods_link_label`; a `messages` override for the old id no longer applies, so move it to the new one.
- The checkout's `error` event is typed with an `Error` as its payload, like every other element's. It was typed as `{ title, message }`, which nothing ever sent.
- An element given a portal object meant for another element logs `PORTAL_TYPE_NOT_ALLOWED`, once, and dispatches it as an `error` event. The checkout logged `INVALID_TOKEN` for it.
- An error the UI library recovers from by itself, such as a date it can only format in the browser's own time zone, is logged as the warning `UI_COMPONENT_RECOVERED` rather than as `UNHANDLED_ERROR`.
- A JSON response that cannot be parsed is logged once, as `REQUEST_PARSE_FAILED` with the request's `path`, `method`, `statusCode` and `requestId`. It used to be logged a second time as `REQUEST_FAILED`, and without that context.
- The wallet balances block offers Top up, Automatic top-up and Cancel only where it can open them. The standalone `<solvimon-wallet-balances>` component no longer shows these buttons, which did nothing there; the customer overview and subscription details screens still offer them. On the subscription details screen, a wallet offers only the top-ups billed on that subscription.
- The wallet balances block now emits `payment-failed` when a top-up charge fails, and `auto-top-up-saved` when an automatic top-up rule set up alongside a top-up is saved, so the host can reload the wallet.
- The top-up modal's "Between {minimum} and {maximum}" line is gone: the bounds now sit beside the amount field's new "Amount" label. Its message id, `topup_modal.flexible_option.bounds`, is no longer used, so a `messages` override for it no longer applies.
- The invoices list caps `pagination.batchSize` at the documented maximum of 50, and at a minimum of 1. A value that is not a number, such as a string passed from plain JavaScript, falls back to the default of 15.
- The payment history lists its attempts in the order it shows them, and the invoice's wallet balance table toggles each row with a button that reports whether it is expanded, so screen readers read and operate both as they appear.
- Each invoice row's button now has an accessible name, "View invoice {invoiceNumber}" (`invoice_table.row.view_invoice_aria_label`).
- The invoice PDF download asks for `Accept: application/pdf` and sends no `Content-Type`, instead of sending `application/pdf` as its `Content-Type`.
- A request the API rejects with a 401 is now retried once with a renewed access token. It fails and logs `REQUEST_FAILED` only when no renewed token can be had, or when the retry is rejected too. Requests also wait for the token to be refreshed first when it is within a minute of expiring. However many requests need a new token at once, they share one refresh. After a refresh fails, requests do not start another one; instead the refresh is retried every 30 seconds, and when the tab becomes visible, until one succeeds. This holds even when the token is still far from expiring. Hosts may therefore see fewer `REQUEST_FAILED` entries with a 401 status. `SESSION_EXPIRED` still means the session cannot be renewed and the host has to issue a new portal token.
- The SDK now judges when the access token expires from `expires_in` on the identity response instead of the token's `exp` claim, so a client clock that is set wrong no longer makes it refresh too early or too late.
- Checkout reads a `coupon_code` query parameter only when it could be a code. It trims the value and ignores it when it is empty, longer than 256 characters, or contains whitespace or invisible or control characters, such as a zero-width space. A `couponCode` set in the `configuration` is used as given.
- An element renders only for a published portal object of the type it accepts — `INIT_PRICING_PLAN_SUBSCRIPTION` for the checkout, `CUSTOMER` for every other element — and, for any other, makes no API call at all, not even the token exchange. A revoked portal logs `RESOURCE_REVOKED`; the checkout shows its "Checkout not available" notice, and the other elements, which used to render and call the API with it, say that they are no longer available (`sv-portal-unavailable`). Another type logs `PORTAL_TYPE_NOT_ALLOWED` and renders nothing; the checkout used to throw on one and log `INVALID_TOKEN`.
- Each element's `define` function returns the tag name the element is registered under. Calling it again returns that name rather than registering another.
- `@import` rules are removed from `cssOverrides`. Browsers that adopt stylesheets ignored them and the others loaded them; load fonts and other stylesheets from the host page.
- Fewer API requests: the pay invoice screen no longer loads payment methods it does not show, and the subscription cancellation modal shows the payment method `SubscriptionDetails` already loaded instead of listing them all again. A pricing with an empty name is now labelled by its product's name in subscription summaries.

### Removed

- The CommonJS build. The package is published as ES modules only. On Node 20.19 or later, `require()` still works, because Node loads the ES modules directly. A Jest setup that does not transform ES modules needs `@solvimon/solvimon-web` added to its `transformIgnorePatterns` exceptions. Bundlers that loaded the CommonJS build bundled every screen and component up front; the ES build loads each one only when it is used.

### Fixed

- After returning from a payment redirect, checkout's seats and one-time item steppers can be lowered again. The quantities the customer had chosen became the lowest the steppers allowed, so a customer who had raised them before paying could only raise them further. The lowest is the order's quantity again, matched to each seat or item by its config rather than its position in the list. A restored quantity below the order's is raised to it, and a config the restored form lacks keeps its row.
- Checkout on a plan that offers a single billing period no longer fails at Pay with `billing_period is required when the pricing plan version has billing period settings configured`. The billing period was only sent when the plan offered more than one, but the API needs it whenever the plan has billing period settings. The invoice preview now sends it too, so it prices what is charged.
- The published type declarations type-check in a project that does not set `skipLibCheck`. Two of them imported `@solvimon/solvimon-ui`, which a consumer cannot install, and reported `Cannot find module`; the provider props they need now ship with the package. A helper type copied from the Solvimon types reported `Generic type 'Optional' requires 2 type argument(s)`.
- A return from a Stripe redirect counts as paid only once Stripe says the payment succeeded. It was read from the address alone, so typing the redirect parameters into it showed the payment as paid and fired `payment-success`. The payment form stays away while the payment is checked, so the customer cannot pay again meanwhile.
- Checkout handles a return from a payment redirect like any other payment: `onPaymentSuccess` is called and `success_url` is followed. It marked itself paid from the address before the payment form could confirm the payment, so neither happened and the customer had no way on.
- The Adyen drop-in no longer spins for good after 3DS or another additional-details step: a refused payment now shows as refused. A successful return from an Adyen redirect shows the completed card, and a refused one shows its failure instead of an empty payment section.
- The pay invoice screen shows the invoice as paid and takes the pay button away once a payment succeeds, and reloads the invoice. "Pay" stayed enabled on an invoice that had just been paid.
- An Apple Pay payment that got no answer, failed with a 5xx or is still pending no longer tells the customer to try again; checkout says it may still go through and not to pay again.
- The pay button no longer keeps spinning after a payment that was never sent. With Stripe, a press before the payment form was ready or a submit Stripe rejected left it waiting for good; with Adyen, so did closing a wallet's payment sheet or the PayPal popup. The button now comes back, in checkout, the pay invoice screen and the payment method form. A Stripe payment submitted just as its form was set up anew, for example after a change of amount, is no longer refused by Stripe.
- Checkout keeps the pay button off while its payment methods failed to load, when there is no payment form to pay with. Going back to a country whose payment methods were already loaded now clears a load failure of the country in between, so the error card goes and "Try again" works.
- Calling `submit()` on the payment method form while it is still loading no longer leaves it pending for good.
- An Adyen 3DS challenge is shown once. It could be shown twice, and the second verification reported "Payment failed" after the payment had gone through. The customer can now click the challenge while the payment is pending; the payment form was dimmed and did not take clicks.
- A customer can no longer pay twice with Adyen by pressing Enter in a card field, or the drop-in's own PayPal button, and then Pay, or by paying through a second payment method on the same screen while the first payment is on its way. Checkout, the pay invoice screen and the payment method form hold their pay button as soon as any payment starts, and checkout keeps its form for a redirect that such a payment leads to.
- An Adyen redirect return is confirmed once, by the payment form of the payment acceptor it names. A reload sent the spent result to Adyen again, "Try again" on the error card reloaded the page and so could never retry, and with several Adyen payment methods each one confirmed the same return. "Try again" now starts the form over in place. A redirect result that is not one Adyen could have issued is not sent, and is reported as unconfirmed.
- Coming back from 3DS while storing a payment method now confirms the method; the form that handles the return only opened after "Add payment method" was pressed.
- Only one Adyen drop-in is shown when the payment form is rebuilt while it is still loading, and no drop-in is built while a returned payment is being confirmed, so a second payment cannot start before the first is known.
- The Stripe card form keeps what the customer typed when the amount changes, for example after a promotion code, a seat change or a new country. Stripe's payment form was mounted a second time beside the first, so the customer lost the card details and Pay submitted the empty form. The billing country on the payment is the one chosen last.
- The Stripe payment form now loads on a page sandboxed without `allow-same-origin`; it was never set up there. The publishable key, email and name are now posted to the Stripe frame for the page's own origin only, rather than for any origin, except on a page whose origin is opaque.
- The frame that holds the Stripe payment fields has an accessible name, "Payment form", in the customer's language.
- Checkout charges the price of the order as the customer last changed it. An invoice preview that answered after a later one replaced it, so the amount paid could come from earlier seats or another country, and a change made in the same moment as another, such as an email typed while the country changed or the country filled in from the customer's location, was not priced at all. Pay now also waits for the preview.
- Checkout offers the payment methods of the country chosen last. A slow lookup for a country the customer had left could replace them and authorize the payment through that country's payment acceptor, and a failed lookup the customer had moved on from kept the error card and the pay button off.
- A promotion code that the latest invoice preview turns down is no longer shown as applied, and removing a code while it is still being applied no longer says it could not be applied.
- Checkout no longer fills in a later visit, or another plan, with the previous customer's details, seats and add-ons. The form is kept per subscription for a payment redirect only, restored on a return within the hour, and cleared once the payment ends on the page. A restored promotion code shows in its section, the email the host passes is not overwritten, and saved values that do not fit the form or the plan are dropped in favour of the plan's own.
- The failures of loading payment methods in checkout, and of loading on-demand items for a subscription that moved on to another schedule, are logged with their error; they were logged with none.
- Checkout requires the legal name on a company purchase and shows when it is missing. The check never applied, so a company purchase went through with an empty legal name.
- Checkout no longer blocks the pay button on a VAT number the customer cannot see. A VAT number typed on a company purchase was still checked after switching back to an individual purchase, or to the US, where the field is hidden, so submitting did nothing and showed no error. Such a VAT number is also no longer sent with the invoice preview or the payment; it stays in the form and is sent again once the field is shown.
- The checkout postal code shows its own error. It showed address line 1's, so in the US a missing postal code went unflagged once the address was filled in, and a filled-in postal code was flagged when the address was missing. Postal code and state errors now show below the field, keeping the three fields on one row.
- The checkout's VAT check result now clears when the VAT number, country or legal name changes, and a check answered after such a change is ignored. When the EU VAT service cannot give an answer, or the check fails, checkout says the VAT number could not be checked right now, instead of calling it invalid.
- Address line 2, postal code, city and state carry a label for screen readers, in the customer's language, in checkout and the billing information form; they had only a placeholder.
- Checkout no longer charges the price from before the customer's last change. The price is loaded 200ms after a change to the seats, add-ons, country or another field that prices the order, and paying within that time authorized the previous amount and currency against the new order. The pay button now stays off until the new price has loaded, and every way to pay, including Enter in a card field and the express payment sheet, first waits for the price of the form as it is. If that price cannot be loaded within 10 seconds, the payment is not sent, checkout says so and the pay button is released; a change made while the payment waits is followed, and if the order changed again by then, checkout says the price changed instead. Once the price has settled, the plan, the customer details and the promotion code are locked until the payment goes through or fails, and the amount and order sent are the ones from that moment, so a change made while a card gateway creates its token is no longer authorized at the price from before it.
- `SubscriptionManagement` prices a change on the schedule that is billed now. From the second change on, it priced the change on the first schedule the subscription ever had, which had ended.
- `SubscriptionManagement` only commits a change the customer has made and seen the price of. It could commit while the price was still loading or had failed, and committing what the subscription already had started a duplicate schedule. It shows an error when the subscription cannot be loaded and says so when there is nothing to change, where it showed an empty page. The form is locked while the change is committed, and Enter in the form commits it.
- `SubscriptionDetails` lists the upgrades, and the cancel confirmation names the pricings, of the schedule billed now rather than one that has yet to start.
- A pricing customized for the subscription is listed under Upgrades at its customized price, and `SubscriptionManagement` names its group. Both looked it up on the plan, where it does not exist under the id the subscription bills it by, so it was left out.
- `SubscriptionDetails` offers Renew only for a cancellation that has yet to take effect, and Cancel whenever the subscription is active and not already cancelled. A pending plan change counted as a cancellation: it showed Renew, which asked the API to undo the plan change, and hid Cancel. Neither button is shown for a subscription that is no longer active or is not a `BILLING` subscription, which the API refuses both for.
- The cancel and renew confirmation dates the end of the billing period and the renewal deadline in the customer's timezone, as the subscriptions list does, where it used the browser's. Its copy no longer switches while it closes, and the cancel confirmation is dismissed with "Keep subscription" rather than "Cancel".
- `SubscriptionDetails` keeps the subscription on screen when reloading it after a cancel or renew fails, where it replaced the screen with "Unable to load this subscription" next to the confirmation.
- `SubscriptionsList` and the subscriptions block of `CustomerOverview` say so when the subscriptions cannot be loaded, where they showed "No subscriptions". A failed load no longer leaves the block loading for good.
- `SubscriptionsList` shows a "Load more" button while there are more subscriptions, where it showed only the first 15.
- The cancel confirmation names each enabled pricing once, where a pricing offered on more than one schedule was named once per schedule.
- The billing information form saves the customer's edits. Its Save button stayed disabled whatever the customer changed, and its checks looked at the values the form started with. After a save, the form starts again from the details as saved, so Save turns off and the details show as the API stored them. A second press while a save is running is ignored.
- The billing information form says why a save failed. An API error shows on the field it names, including the email field, or as a general error when the form does not show that field; a failed save showed nothing.
- The billing information form checks the country, legal name, VAT number and the address fields the country needs, with the rules checkout uses. Emptying the VAT number removes it from the customer.
- Saving the billing information form leaves the customer's stored tax ids alone unless the VAT number was edited. Every save replaced them all with the first one, retyped as a generic tax id, and a stored tax id outside the EU, such as a Canadian GST/HST, Australian GST or US one, blocked every save. An edited VAT number now changes only the first tax id and keeps its type.
- The `error` event now fires. An error an element does not handle itself, thrown while it sets up, renders, watches or handles an event, is logged as `UNHANDLED_ERROR` and dispatched as an `error` event on the element, with the `Error` as the first item of `event.detail`. Such errors used to reach neither `onLog` nor the event.
- An element mounted before its required properties were set, as plain HTML does when a script sets them after `define()`, renders once they arrive. It used to throw while setting up and stay blank for good. The same goes for the invoice components without a `configuration.invoiceId`.
- An unknown `environment` is reported through `onLog` and the `error` event instead of only to the console.
- The `log` and `action-request` events, and `cssOverrides`, work from the moment an element starts rendering. Entries logged while it rendered for the first time used to reach `onLog` without a `log` event, and an action requested then went ahead without an `action-request` event the host could cancel.
- An `onLog` callback that throws no longer replaces the error being logged, or stops the other log outputs. Its error is rethrown outside the SDK, where the page's own error reporting sees it.
- The `billing-information-form` component logs a customer that fails to load as `INITIAL_DATA_LOAD_FAILED`.
- A save the `billing-information-form` component is refused, a default payment method the API refuses, and a failed reload of the payment methods after subscription management stores one are reported once, as `REQUEST_FAILED`. They also escaped as unhandled promise rejections.
- The logger reads `onLog`, `logLevel` and `environment` each time it logs. An element whose properties were set after it was appended never called that `onLog`, and kept writing to the console with `environment` missing from its entries even once it was set to `LIVE`.
- `UNHANDLED_ERROR` entries carry the `componentName`, `environment` and `url` every other entry has, so a page with several elements can tell which one failed.
- The top-up modal checks the amount the customer chooses, and says under the field why it was refused: empty, zero or less, or outside the item's minimum and maximum. Such an amount was sent to the API, or silently refused.
- A top-up is charged on the schedule of the top-up item the customer chose, and an automatic top-up rule set up with it is billed on that schedule too. It was charged on the first item's schedule, so a wallet shared by several subscriptions could bill the wrong one.
- The top-up modal says when a top-up fails, telling a declined payment apart from any other failure; the spinner just stopped. When the automatic top-up rule set up with a top-up could not be saved, the receipt now says so, and Done waits until that save is over.
- The automatic top-up modal shows why a rule could not be saved, and turns Save off with a note when the wallet has nothing a rule can charge; Save did nothing. Its subtitle reads "auto top-up" instead of "auto top so", and the Dutch subtitle is complete.
- A switched-off automatic top-up rule no longer blocks the top-up with an error under a field the customer cannot see, and is no longer saved.
- Credits are converted to money with the minor units of the currency charged, such as none for JPY and three for KWD or BHD, instead of always two decimals.
- When the total of a top-up cannot be calculated, the modal says so instead of showing a loading placeholder for good, and a total that is about to change is dimmed until the new one arrives.
- Each wallet row opens its own wallet when a top-up item grants credit to several wallets; every row opened the first.
- A subscription with no name or reference is named after its plan, or "Subscription 2" and so on, in the top-up modal, instead of by its id.
- The invoices list no longer offers Pay on an invoice that cannot be paid. It only checked `paid`, so credit notes and invoices with nothing left open got a Pay button that led to a payment the API refuses. Pay now shows only for a `FINAL` invoice that is not a credit note, has an amount left open and is not paid by either `paid` or `payment_status`. The list only receives `FINAL` invoices from the API, so drafts, empty and voided invoices were never affected.
- The invoice details component no longer goes blank when the invoice's payments fail to load: it fetched payments it does not show, and a failure there discarded the invoice too. It now fetches only the invoice.
- The invoice, invoice header, invoice details and payment history components show their loading skeleton while the invoice loads, where they rendered nothing, and load the new invoice when `configuration.invoiceId` changes instead of keeping the first one.
- Invoice dates are given in the timezone the invoice was issued in (`invoice.timezone`) rather than the customer's current one, as the API does when it dates the invoice's periods: in the invoices list, and everywhere on the invoice and invoice header components, including the header, the summary's line periods, the invoice details and the wallet balance table. One invoice no longer shows a different date in its header than in its details. The customer's timezone is still used for an invoice without one.
- The invoices list's "Load more" button shows that it is loading while the next batch loads.
- A session no longer lapses in a background tab or after a laptop sleeps. The token was refreshed only by a 30-second timer, which browsers throttle in the background and which stops during sleep, so the first request afterwards failed with a 401. Requests now refresh an expiring token before they are sent, and the token is also checked when the tab becomes visible again. An access token without an `exp` claim was never refreshed at all; that is fixed too (DD-3547).
- A malformed portal token no longer leaves every later element with that token blank. The token was parsed after its shared session had been registered, and the failure threw before the cleanup hook was set up, so the session leaked and nothing was logged. The token is now parsed first, and a malformed one logs `INVALID_TOKEN` (DD-3547).
- `SESSION_EXPIRED` and `INVALID_TOKEN` now reach the elements still on the page. When several elements shared a portal token, these entries went to the `onLog` of the first element that mounted, even after it had been removed. Every mounted element that shares the token now receives them. The `REQUEST_FAILED` entry from a failed refresh goes to an element still mounted, or nowhere when none is (DD-3547).
- Ids the SDK puts in a request path, such as a customer, invoice, subscription or payment method id, are now sent as one encoded path segment. An id containing `/`, `?`, `#` or `..` could point an authenticated request at a different endpoint. An empty id, `.` or `..` now fails without sending a request.
- The checkout description no longer renders the price and billing period as HTML. They are shown as text, with the amounts still in bold.
- The README examples work: they passed a `token` attribute, which no element has, and so failed with `portalObject is required`. They now set `portalObject` as a property. The core README no longer shows a `token` option or a `sandbox` environment, and lists every registered id.
- Properties changed after an element has mounted take effect. A `portalObject` with another token or a new `environment` starts the element over with them; a new `invoiceId` or `subscriptionId` in `configuration` loads that invoice or subscription; `experimentalFeatures` apply in place; and a checkout `couponCode` set before the subscription has loaded is applied. Each was read once, when the element mounted.
- Mounting an element through `createSolvimonCore` after defining it under your own tag name — `defineSolvimonCheckout('acme-checkout')`, say — no longer throws `NotSupportedError`. The core mounts it under the name you chose.
- The payment method form uses the `countryCode` property it declares. It overrides the customer's country for the payment methods offered and the payment form; it was ignored.
- At exactly 640px wide, components that switch between a mobile and a desktop layout now use the desktop one, as their `sm:` styles already do. They used both at once.
- Checkout says a trial is "Free" however the API writes its zero amount; it only recognised `0.00`. Where it states a fallback amount, that amount is now in the checkout's own currency instead of always in EUR.
- The promotion code field tells screen readers a code is applied only once checkout has accepted it, and announces nothing for a code it turned down. Pressing Enter in the field applies the code once; it applied it twice.
- A checkout note no longer reads an underscore inside a word, such as `customer_reference_id` or a URL, as italics.
- The seat labels and prices are now in Dutch for the `nl-NL` locale ("Plaatsen", "per plaats"). They were shown in English.

## [0.1.0-alpha.27] - 2026-10-12

### Added

- Checkout tells one-time charges apart from the subscription when an invoice holds both, such as a plan that also sells hardware, shipping or a swap. The order summary lists them under "Subscription" and "One-time charges" headings, with a subtotal where a group has more than one row, and states what the subscription then renews at below the total. The plan editor heads its one-off items "One-time items" and prices each row "per unit, one-time". The description above the pay button and the agreement beside it state what is due today and, separately, what the subscription costs per period after that; for a plan billed on usage, they say that usage is billed every period. An invoice with only subscription charges reads as before. The one-off item price label's message id changed from `units.price_per_unit` to `units.price_per_unit_one_time`; a `messages` override for the old id no longer applies, so move it to the new one.
- When checkout cannot tell the recurring part of the invoice from the one-off part, for example because an invoice-wide discount applies, it logs `RECURRING_AMOUNT_UNRESOLVED` as a warning and falls back to its previous wording instead of naming a price per period.

### Changed

- The published build no longer carries `data-testid` attributes. Tests that select the SDK's elements by test id must use another selector.
- `jwt-decode` and `@stripe/stripe-js` are no longer dependencies of the package; their code was already bundled. The package now declares `engines.node` as `>=20.19.0`.
- Express payment methods (Apple Pay) are rendered only where the `express-checkout` flag is on.

### Fixed

- Checkout no longer presents one-time charges as a price per period. It labelled the whole first invoice "per month", so every one-off item raised the stated monthly price, and the express checkout passed that figure to Apple Pay as a recurring charge. The recurring amount now comes from the plan rather than the first invoice. An order with nothing that renews is shown and authorized as a one-time purchase. A plan billed on usage is still authorized as recurring, even when its first invoice carries no usage yet.
- The order summary's "+ Usage" note now appears at checkout for a plan billed on usage. It only appeared once usage had been reported, which never happens before checkout. Only add-ons and group items the customer selected count towards it.
- The billing period selector no longer counts one-time charges in its prices and "Save" badge. A one-off charge was counted twelve times on the monthly option and once on the yearly one, which overstated the savings. Each option now shows its recurring price.
- The express Apple Pay payment now creates the subscription it pays for and shows its outcome. It used to charge the customer without creating anything, show a refused payment as a success, and leave the sheet waiting when the checkout form was incomplete. It now passes the street and state from the Apple Pay contact to the checkout, and hides the button on devices that cannot pay with Apple Pay. A failed express payment tells the customer it did not go through.

## [0.1.0-alpha.26] - 2026-10-08

### Added

- The subscription details screen offers the subscription's on-demand items. When the subscription has any, an "Available on demand items" block (`sv-on-demand-items-card`) opens an order form (`sv-charge-on-demand-modal`) where the customer picks items, sees the total and pays with a saved or new payment method. To find them, the screen now requests `GET /portal/pricing-plan-schedules/{id}/on-demand-pricing-items` on mount for a `DEFAULT` subscription; if that fails, the block is left out and `ON_DEMAND_ITEMS_LOAD_FAILED` is logged.
- The subscription details screen takes an `onInvoiceCreated` callback in its `configuration`, called with `{ invoiceId, paymentStatus }` as soon as an on-demand order creates an invoice. The order creates an invoice whether or not its payment went through: `PAID` and `OVERPAID` are settled, while `UNPAID`, `PARTIALLY_PAID` and a missing status are an invoice still to be paid. An order that fails is not reported there; it reaches `onLog` instead, as described below.
- An on-demand order ends in one of three ways. When it is placed, the receipt says whether its invoice is paid or not paid yet; an unpaid invoice is a payment still in progress, such as a SEPA debit or one waiting on 3DS, which the response cannot tell apart. When the payment was refused (a `422` about the `PAYMENT` resource), the customer is told the order's invoice is in their invoice list, waiting to be paid; any other `422`, such as a customer that cannot be invoiced, ends on the generic error. Any other failure ends on a generic error that also points there, since the order may or may not have gone through. Quantities are checked before anything is previewed or charged: a FLAT item takes a whole number of 1 or more, and the order holds until every quantity is one. A refusal the customer can fix keeps them on the order instead: a payment method that can't pay this subscription, items that weren't accepted, or a subscription that can't take orders right now, which also disables the pay button. Every failure is logged with the response's `statusCode`, `field` and `requestId` and an `outcome`: `ON_DEMAND_CHARGE_REFUSED` (warning) for `PAYMENT_METHOD`, `PRICING_ITEMS`, `SUBSCRIPTION_INACTIVE` and `PAYMENT_FAILED`, and `ON_DEMAND_CHARGE_FAILED` (error) for `FAILED`.
- The subscription details screen takes a `canViewCreatedInvoice` option in its `configuration`, `false` by default. When set, the receipt of an on-demand order, and the step shown when the payment of a placed order was refused, offer a "Go to invoice" button that sends the existing `view-invoice` action request; set it only when you handle that action request. Without it, the receipt offers only a button to close it, and an unpaid order tells the customer to find the invoice in their invoice list.
- An invoice with the `SELF_BILLING_UK_DOMESTIC` tax note says, in its invoice summary, that the VAT shown is the customer's output tax due to HMRC.

### Changed

- `INVOICE_PREVIEW_FAILED` and `PAYMENT_METHOD_OPTIONS_LOAD_FAILED` carry the same message wherever they are logged, and name the flow in the context instead: `preview` (`CHECKOUT`, `SUBSCRIPTION_UPGRADE` or `ON_DEMAND_CHARGE`) and `flow` (`CHECKOUT` or `ON_DEMAND_ORDER`). Match on the code and context rather than the message.
- The invoice's wallet balance table (`sv-invoice__credits-breakdown`) reads an invoice line's `wallet_balances`, which replaces the deprecated `wallet_balance_details`, and lists every wallet that paid the invoice. A wallet that holds money rather than credits is now included, shown as an amount under a "Wallet balance" label, and the table's first column reads "Wallet breakdown" instead of "Credit breakdown", as in the portal and the invoice PDF. The column header's message id changed from `invoice_credits.credit_breakdown.table_header` to `invoice_credits.wallet_breakdown.table_header`; a `messages` override for the old id no longer applies, so move it to the new one.
- The invoice summary on the invoice component and the PayInvoice screen lists a discount line directly after the line it applies to, and shows commitment and discount amounts including or excluding tax to match the rest of the invoice.

### Fixed

- Checkout, PayInvoice and the payment method form no longer keep the pay button loading after a submit that never reaches the payment provider, such as one with missing or invalid card details: the customer sees what to fix and can submit again. A Stripe or Adyen submit that fails for any other reason now fails the payment and shows the failure state, instead of being only logged while the button kept loading.
- With Adyen Drop-in, submitting Checkout, PayInvoice or the payment method form while no payment method is open now asks the customer to select one. Drop-in validates only the open payment method, so such a submit showed nothing.
- The pay invoice screen no longer offers a payment method the invoice cannot be paid with. It asked for payment methods by customer alone, so they came back with every acceptor that customer can pay through; an invoice may only accept some of those, and authorizing against one it does not accept failed with `400 Payment acceptor ID is not valid for this invoice` — a dead end the customer could do nothing about, which showed up as a generic payment failure and left them unable to pay at all. The lookup now names the invoice being paid, so the API answers with the acceptors that invoice can be paid through, the way the checkout has always scoped its own lookup by subscription.
- The access token now refreshes, instead of the session ending five minutes in. Identity renews a session from a `refresh-token` cookie it sets on `/oauth/token` and reads back on `/oauth/refresh-token`; the SDK sent both calls with `credentials: 'omit'`, under which the browser discards that cookie from the response and sends none on the refresh. Every refresh answered 401, and `AuthProvider` gave up and raised `SESSION_EXPIRED` once the first token expired. Both identity calls now pass `credentials: 'include'`. Every other request keeps omitting credentials, which is still the default.

## [0.1.0-alpha.25] - 2026-10-06

### Added

- The SEPA Direct Debit mandate now also states the refund rights a customer holds against their own bank: that they are entitled to a refund under the terms of their agreement with that bank, that a claim must be made within 8 weeks of the date the account was debited, and that the bank can supply a statement explaining those rights. The rights are held against the customer's own bank rather than the party collecting the money, so the wording reads the same whether or not the screen knows the billing entity to name.

## [0.1.0-alpha.24] - 2026-10-05

### Added

- The Adyen SEPA Direct Debit form now carries the direct debit mandate — a heading and the authorisation itself, naming the billing entity collecting the money — inside Adyen's own card under the IBAN field, where a customer reads it as they enter the account it applies to. Where the billing entity is not known to the screen, the mandate falls back to wording that does not need the name rather than leaving a gap in the sentence. It appears on no other payment method. Adyen offers no SEPA consent string to override and no slot in that card, so the notice is placed into it and re-placed if Adyen rebuilds the card; the selector that depends on Adyen's internals is pinned by a test, so an upgrade that moves it fails the build rather than quietly dropping a legal notice.
- The checkout screen shows the terms and conditions a merchant set on the checkout page, in a footer under the payment form and order summary, where a customer sees them before paying rather than after. They support the subset the Desk editor can produce — text, bold, italic, underline and hyperlinks — and are rendered as components rather than as markup, so a note can never inject anything into a customer's checkout. Anything outside that subset, a raw tag included, shows as the text it is, and a link the browser should not follow keeps its words and loses its href. A checkout page with no note looks exactly as it did — the footer is not rendered at all.

### Changed

- `ContentWithAsideLayout` takes an optional `footer` slot, rendered full width below the content and aside columns. Screens that pass none render exactly as before.
- A failed API call now rejects with an `ApiError` rather than a plain object. It carries the same `statusCode`, `requestId` and `field` as before, and adds what an object literal could not: a name, a message and a stack. A host forwarding it to their reporter was getting "Object captured as exception with keys: field, hasError, message, requestId, statusCode" as the title of their most important issue; it now reads as the error it is. An error body with no message of its own falls back to `Request failed with status <code>` instead of an empty one.

### Fixed

- A request failure that the SDK handles no longer also reports as an anonymous `UNHANDLED_ERROR`. Every failed request was raised through the UI library's error channel as well as being handled by its caller, and came out under the same codeless code whether it was a declined payment, an expired session or a dropped connection — carrying no status, no request id and no useful stack. Hosts ended up alerting on that entry rather than on the one that said what had happened. A failed request now emits a single `REQUEST_FAILED` entry carrying the method, path, status code and request id, grouped by endpoint and status.
- The token refresh answering 401 no longer raises an error-level entry. It is the expected end of a session, and `AuthProvider` already reports `SESSION_EXPIRED` once it is sure — which is the entry worth waking someone. A caller declares such a status with `expectedStatusCodes`, and the failure drops to `warn` while still rejecting.
- The README's guidance on wiring `onLog` to a reporter is back, and this time outside the auto-generated log-code block that had silently eaten it. It now also guards against reporting a non-`Error` as an exception.

## [0.1.0-alpha.23] - 2026-10-02

### Added

- A failed payment now shows the customer a reference such as `SV-7F3K2A9Q`, with a button to copy it, and asks them to quote it to support. The same reference is on every log entry the visit emits, as `reference`, so one a customer sends leads straight to everything that session logged. It is kept for the browser session, so it survives the 3DS redirect and the error card's own reload, and identifies nothing but the visit.

### Changed

- `LogEntry` carries a required `reference`. A host that only reads entries is unaffected; one that constructs a `LogEntry` of its own — in a test double, say — now has to supply it. The schema version stays at 1, since no existing field changed meaning.

### Fixed

- Failed payments reach `onLog` again. Several paths rendered the error card and emitted nothing at all — the Adyen drop-in reporting a failed payment among them — and those that did log passed the caught error as context rather than as the error, so entries arrived with `error` and `errorSerialized` empty and a host forwarding them to their reporter sent an exception with nothing in it.
- A failed payment is now logged with the gateway, the payment acceptor, the payment method type and, where the Solvimon API refused the call, the `requestId` from its `X-Request-Id` header, which is what joins the entry to its server-side logs.
- The error card tells the customer what actually failed. Every gateway failure was shown as "Something went wrong — an unknown error has occurred", whether the card was declined, the form failed to load or the session had expired.
- The error card is translated. Its titles and messages were hard-coded English and appeared untranslated inside an otherwise localised checkout.
- Three failures that left the customer with no answer now say so: a payment whose details could not be confirmed, which used to leave a spinner that never resolved; a drop-in that failed to mount, which used to leave an empty container; and a drop-in error, which told the screen nothing and so left the pay button spinning for good — it now reaches `payment-failed` like any other failure.
- Apple Pay no longer puts the payment credential in the log. The authorized event was logged whole at `info` level, carrying the encrypted Apple Pay token and the customer's billing contact into the host's log sink; only the shape of what arrived is logged now.

## [0.1.0-alpha.22] - 2026-09-29

### Added

- The checkout now lets a customer choose how many units of a one-off flat item to buy, using a stepper under the seats editor that works the same way. The quantity reprices the invoice preview and is carried into the subscription created at payment. A plan with no such items sends the same requests as before.

### Changed

- A downloaded invoice PDF is now named after the invoice number the customer reads on the document — `invoice-INV-001.pdf` rather than `invoice-inv_01abc....pdf`. The download service takes the invoice it is downloading instead of just its id, and an invoice still waiting for a number falls back to that id.

### Fixed

- The seat and unit counts in the checkout steppers are visible again. Text and feedback elements from `@solvimon/solvimon-ui` had lost their colours, and in the steppers that left the count transparent.

## [0.1.0-alpha.21] - 2026-09-28

### Added

- The payment method form now reports when it has finished. A host driving its own footer can read `isCompleted` and hide the built-in button, and `configuration.successRedirectUrl` — declared until now but read by nobody — puts a Continue button on the confirmation rather than navigating on its own.

### Changed

- Moved to `@solvimon/solvimon-ui` 1.9.1, a patch that leaves the component API as it was. One surface shifts with it: the invoice summary rows carry a smaller text size than before.
- The subscription details screen now loads its schedules on demand rather than up front, which is a fifth less for a host to download to mount it. The schedules only ever rendered once the subscription had arrived, so nothing appears any later than it did.
- The checkout now loads its plan customization editor on demand rather than up front, which is a twentieth less for a host to download to mount it. The editor only ever rendered once the subscription had arrived, so nothing appears any later than it did.
- The Adyen SDK is now loaded through a single entry point, so a bundler can drop the exports the SDK never reaches for. The shared chunk behind every screen that mounts a payment form goes from 581 kB to 444 kB raw, and from 160 kB to 126 kB gzipped.

### Fixed

- A screen is no longer mounted twice while its translations load. Each one was built against the English fallback, then thrown away and built again once its catalogue arrived, so a single checkout asked for two subscriptions, two invoice previews and two sets of payment method options — and the first of each priced a screen the customer never saw. A screen now renders once its catalogue is in, and asks for what it needs once.
- The checkout no longer starts filled in with details from a previous visit. Restoring a form after a payment return failed part way through and left the stored state behind, so the next checkout in that tab silently carried the entries of the one before it.
- The checkout now tells the host about an email address or country code it cannot use. Both were rejected in silence — the value dropped and the field left empty — so an integrator had nothing to go on. A read-only email the checkout rejected also locked an empty field, leaving the customer unable to enter one at all.
- A checkout no longer asks the gateway twice for the payment methods on offer when the country and the amount land in the same tick. A lookup now joins one already in flight for the same request.
- Storing a payment method now updates the list on the payment methods screen. The card previously appeared only after a page reload, on the one screen whose purpose is adding them.
- An invoice that has already been paid is no longer offered a pay button reading €0.00, which threw when pressed.
- Following a payment link to an invoice that cannot be loaded now shows the error. The customer was left on an empty screen with no sign of whether the link was wrong, the invoice gone, or the page still loading.
- Stripe now keeps a card only where the customer said it could. The option that stores the method was set on every payment regardless of the answer, so the pay-invoice checkbox changed nothing. Whether the method is ultimately stored also depends on the API honouring what the payment was created with.
- The payment method form no longer offers a save once the method is stored. The gateway swaps its fields for a confirmation, but the submit button sits a level up and stayed put — most visible with SEPA, which completes without ever leaving the page.
- The success card no longer promises a redirect that is not coming. Only a checkout goes on to redirect; paying an invoice and storing a payment method both end on that card and stay put.
- The SDK no longer writes stray `console` output when loaded as ES modules. Those statements were only ever stripped from the CommonJS build, so the console noise an integration saw depended on which format its bundler picked. Logging through `onLog` and the `log` event is unaffected. The published package is also a tenth smaller to install.

## [0.1.0-alpha.20] - 2026-09-23

### Added

- Paying an invoice now asks whether to keep the payment method. The checkbox is offered ticked, and the one authorization that pays the invoice stores the method with it, so the next invoice can be paid without entering the card again. Unticking it pays the invoice and stores nothing — where the method was stored regardless before.
- Log entries can carry a `fingerprint`, so a consumer forwarding them to their own reporter can group by something narrower than the log code — a misconfigured merchant as one issue rather than one per invoice.
- German (`de-DE`) and Italian (`it-IT`) are now supported locales, fully translated and selectable wherever `en-US` and `nl-NL` already were.

### Changed

- Moved to the `@solvimon/solvimon-ui` 1.9.0 component API, which replaces `Typography`'s `shade` and `Button`'s `color`/`variant` with the semantic `color` and `intent` roles, and the same on `Chip`. Two surfaces shift with it: the invoice table loses its zebra striping and row hover, which the table now decides for itself, and the VAT check button is no longer green, there being no green intent to map it to.
- The invoice table's pay button is now sized to the status chip it stands in for, so the status column keeps one height from row to row.

### Fixed

- A payment gateway that offers no payment methods no longer renders as a blank region. Adyen's drop-in is not mounted when there is nothing to put in it, and the pay-invoice and payment-method-form surfaces say the payment cannot be taken — naming the seller and offering the invoice download — instead of showing an empty form. They also tell loading apart from unavailable, rather than rendering both the same way.
- The promotion code toggle's aria label is now translatable. It built its message and id with a ternary, so FormatJS never extracted either string and the label stayed English in every locale.

## [0.1.0-alpha.19] - 2026-09-03

### Added

- The published package now carries its own type declarations, so building against the SDK no longer requires access to Solvimon's private type packages.
- Pricing plan schedules now show the price customizations that apply to them.
- Added the z-index steps the shared Tailwind config was missing.

### Changed

- Each entry is now loaded on demand and exposes a single export, so a host only pays for the screens and components it actually mounts.
- The shared UI library is now split per entry, which cuts what mounting a single screen pulls in.
- The checkout now confirms a successful sign-up only once the payment has gone through.
- Removed the superseded subscription management screens, along with a number of components nothing mounted: the placeholder components, the payment provider form, the invoice block content components and the customer billing information block.
- Consolidated duplicated internals — one way to read pricings off a schedule, one payment method options composable, one custom element factory, one query string builder, one shell for both wallet modals and one contract for the gateway forms — with no change to behavior.

### Fixed

- Fixed every entry the registry can mount being reachable in the published package, and ESM and CJS entries now carry the file extensions that identify them.
- Fixed the published type declarations not resolving for a consumer.
- Fixed a refreshed access token not being applied, and the token now being read per request.
- Fixed API error messages being reported as a parse failure, and every response now has its media type and status checked.
- Fixed the payment method lookup failing silently in the checkout, which now reports the failure and offers to retry.
- Fixed a partial configuration dropping the options it left out, and the customer overview not passing its configuration to the payment methods block.
- Fixed the Provider being mounted twice in two entry components.
- Fixed translated strings sharing message ids, so each string is translated on its own.
- Stopped shipping a stylesheet that a consumer could not use, and kept the internal environments out of the published package.

## [0.1.0-alpha.18] - 2026-08-24

### Added

- Added automatic wallet top-ups: a customer can set a balance to top itself back up, choosing the level it may drop to, the amount that buys it back and the payment method to charge, and is asked to confirm before an existing one is switched off.
- Added cancelling and renewing a subscription from inside the SDK, confirmation modal included, so the host no longer has to handle either itself.
- Added deleting a saved payment method.
- The Subscription Details screen now shows the payment method a subscription is billed to.
- A wallet top-up now asks which subscription it is bought for when more than one could carry it, and offers only the on-demand items that subscription actually prices.

### Changed

- A top-up now requires a payment method before it can be charged, and says so plainly when the customer has none to choose from — in the checkout as well as the top-up modal.
- The wallet top-up and automatic top-up flows now step sideways between panes, so a customer who leaves to add a payment method returns to the choice they were part-way through rather than starting it again.
- Expanded resources are now requested with a single "expand all" parameter rather than listing each relation, which means responses carry every expandable relation.
- A subscription now always starts at the moment it is created.
- The delete payment method confirmation now matches the subscription cancellation one.
- Tightened the spacing of empty states and of the rows listing enabled pricings.
- Updated the shared Solvimon UI package to 1.7.8.

### Fixed

- Fixed the payment method error being hidden when the customer had no methods to choose from.
- Fixed an error left over on a modal after it was closed and opened again.
- Fixed a class passed to a modal being dropped instead of applied.
- Fixed reported dependency security advisories.

## [0.1.0-alpha.17] - 2026-08-13

### Added

- Added a Subscription Details screen showing a subscription's plan, wallet balances, and the upgrades available on it.
- Added a Subscription Management screen where customers can change the plan a running subscription is on, with an order summary that prices the change before it is committed and a confirmation once it goes through.
- Added wallet top-ups: customers can top up a balance from the customer overview and see what the top-up will be invoiced for before paying.
- Added the ability to apply a promotion code during checkout, including codes supplied up front.
- Added a modal for adding a payment method, so a customer adding one mid-flow keeps the choice they were making.
- Added a payment method selector for choosing between saved payment methods.
- SDK logs are now mirrored to the browser console outside production.

### Changed

- Upgrading is now offered per pricing on the Subscription Details screen instead of by a single button on the subscriptions list. The list's `showUpgradeButton` configuration option has been removed along with it.
- The Upgrade Subscription screen is now called Subscription Management.
- The payment method form can now be driven by the surrounding screen, which can submit it, hide its button, and set its title.
- Adding a payment method is now only offered when the customer has methods available to add; otherwise the selector says none are available.
- Wallet balances are now rendered with the shared Solvimon UI component.

### Fixed

- Fixed component styles from the Solvimon UI package not reaching the SDK's components, which left parts of the interface unstyled.
- Fixed the checkout silently loading nothing when a subscription's response left out its nested schedule: neither the invoice preview nor the available payment methods appeared, and no error was reported.
- Fixed classes passed to the promotion code section and the seats editor being dropped instead of applied.

## [0.1.0-alpha.16] - 2026-07-28

### Fixed

- Fixed the Stripe payment form failing to load when the portal is embedded inside another site's iframe.

## [0.1.0-alpha.15] - 2026-07-27

### Added

- Added a Payment Methods Management screen where customers can view, add, and manage their saved payment methods.
- Added a Payment Methods list component.
- Added Stripe as a payment provider alongside Adyen across the checkout and payment flows.
- Added the ability to set a default payment method.
- Added an Invoice header that surfaces key invoice summary details.
- Added an optional `name` prop to the payment form.
- Added an `X-Client-Version` header to outgoing API requests.

### Changed

- The pay button now shows a loading state while a payment is being processed.
- Checkout form state is now preserved and restored across payment redirects.
- Express payment methods are now shown only for Adyen.
- The screen aside is now optional.
- Removed the "Continue to merchant" button from the payment flow.
- Improved the authentication mechanism.

### Fixed

- Fixed the Invoice component ignoring its resolved props.
- Fixed list items not resetting when the initial page of data is refetched.

## [0.1.0-alpha.14] - 2026-06-17

### Added

- Added support for on-demand items when upgrading subscriptions.

## [0.1.0-alpha.13] - 2026-05-30

### Fixed

- Fixed the invoice preview not updating when form fields, seat values, or enabled pricing selections change in the checkout flow.

## [0.1.0-alpha.12] - 2026-05-29

### Fixed

- Fixed the payment button remaining disabled after selecting a payment method in the drop-in.

## [0.1.0-alpha.11] - 2026-05-29

### Fixed

- Fixed payment authorization and tokenization incorrectly reporting success when the payment was refused by the gateway.

## [0.1.0-alpha.10] - 2026-05-29

### Changed

- Adyen CSS is now inlined into the bundle instead of loaded via a `<link>` tag, fixing a MIME-type error in consumer apps that don't serve static assets from the SDK.

## [0.1.0-alpha.9] - 2026-05-28

### Added

- Added structured error and warning logging with log-level control via the `logLevel` prop.
- Added `useWatchAsync` composable for watching async operations with reactive loading state.
- Added support for custom CSS class overrides on SDK components.
- Added comprehensive SDK documentation for error codes, warnings, and component usage.

### Changed

- Logger now emits structured log lines instead of raw `console` calls, making it easier to integrate with external log collectors.
- Default log level changed from `info` to `warn` to reduce noise in production.
- Adyen CSS is now loaded lazily via a `<link>` tag injected into the shadow root, avoiding a blocking stylesheet request on page load.

### Fixed

- Fixed translation loading when used with the async guard pattern.
- Fixed a structured-clone bug that caused computed objects to be incorrectly shared across instances.

## [0.1.0-alpha.8] - 2026-05-22

### Added

- Added a pay-invoice screen for processing outstanding invoice payments.
- Added a `PayButton` component for triggering payment actions inline.
- Added a new details object to the payment response for richer post-payment data.
- Added a payments-by-Adyen KPI metric to the billing overview.

### Changed

- Adyen payment integration is now lazy-loaded, reducing the initial bundle size.
- `PaymentHistoryBlock` inside the Invoice component is now lazy-loaded, reducing the initial bundle size.
- Translations are dynamically loaded at runtime instead of being bundled upfront.
- Replaced `lodash` `cloneDeep` with native `structuredClone` and removed the `lodash` runtime dependency.
- Improved JSON parsing robustness in API response handling.
- Refactored payment method selection flow and checkout redirect handling.

### Fixed

- Fixed XSS vulnerability in checkout redirect handling by sanitizing redirect URLs before navigation.
- Fixed security vulnerability in `js-cookie` (CVE-2026-46625, prototype hijack via `assign()`).

## [0.1.0-alpha.7] - 2026-05-13

### Added

- Added tax ID validation to the checkout form. A composable validates the customer's tax ID against the API and displays an inline notice when validation fails.
- Added a playground with all screens and components for local iteration.
- Added TypeScript declaration files to the build output.
- Added a bundle size comparison bot that posts results as a PR comment on every pull request.
- Added a coverage report step to the CI pipeline.
- Added automatic GitHub Release creation with changelog notes on every release tag.

### Changed

- `BillingInformation` component now loads initial customer data on mount instead of requiring the parent to pass it in.
- Lazy-load Adyen CSS to reduce the initial bundle size.
- Switched to tree-shakable `lodash-es` named imports to reduce bundle size.
- Improved the `watch` script to run JS and CSS builds in parallel.

### Fixed

- Fixed `Checkout` filtering seat quantity inputs by the active billing period only.
- Fixed the email field in the billing information form not updating correctly.
- Fixed security vulnerabilities reported by Dependabot.

## [0.1.0-alpha.6] - 2026-05-07

### Changed

- Published a release pipeline test version. No package behavior changes are included in this release.

## [0.1.0-alpha.5] - 2026-05-06

### Fixed

- Fixed Tailwind CSS content paths that were broken after migrating from `@solvimon/tailwind-config`. The old config resolved to a path two directories above the project root and pointed to source files that are not published in the UI package. The config now scans the UI package's compiled `dist/` bundles, restoring all missing utility classes.
- Fixed TypeScript errors caused by breaking API changes in `@solvimon/solvimon-ui` (renamed/removed props, stricter component types).
- Fixed `Checkout` entry component passing props as flat attributes instead of the expected `configuration` object, which caused `avatar`, `email`, `countryCode`, and `enabledPricingIds` to be silently ignored.

## [0.1.0-alpha.4] - 2026-05-05

### Added

- Added changelog enforcement before release tag creation.
- Added automatic `v<version>` release tag creation when the root package version changes on `main`.
- Added a tag-based npm publish workflow for release tags.
- Added publishing documentation for the GitHub Actions release flow.

### Changed

- Split release publishing out of the main CI workflow.
- Simplified the publish workflow to verify the release tag matches the package version before publishing.
- Updated the main README to link to the dedicated publishing documentation.
- Moved publishing documentation to `docs/development/publish.md`.

### Fixed

- Fixed `InvoicesList` not loading its initial invoice data.

## [0.1.0-alpha.3] - 2026-05-05

### Added

- Initial alpha release.

[Unreleased]: https://github.com/Solvimon/solvimon-web/compare/v0.1.0-alpha.9...HEAD
[0.1.0-alpha.9]: https://github.com/Solvimon/solvimon-web/compare/v0.1.0-alpha.8...v0.1.0-alpha.9
[0.1.0-alpha.8]: https://github.com/Solvimon/solvimon-web/compare/v0.1.0-alpha.7...v0.1.0-alpha.8
[0.1.0-alpha.7]: https://github.com/Solvimon/solvimon-web/compare/v0.1.0-alpha.6...v0.1.0-alpha.7
[0.1.0-alpha.6]: https://github.com/Solvimon/solvimon-web/compare/v0.1.0-alpha.5...v0.1.0-alpha.6
[0.1.0-alpha.5]: https://github.com/Solvimon/solvimon-web/compare/v0.1.0-alpha.4...v0.1.0-alpha.5
[0.1.0-alpha.4]: https://github.com/Solvimon/solvimon-web/compare/v0.1.0-alpha.3...v0.1.0-alpha.4
[0.1.0-alpha.3]: https://github.com/Solvimon/solvimon-web/releases/tag/v0.1.0-alpha.3
