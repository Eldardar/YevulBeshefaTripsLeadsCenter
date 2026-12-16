# earth-tours.co.il (WordPress) – changes made for the CRM

The live site runs the custom "Sini" theme. These edits were made in wp-admin → Appearance → Theme File Editor
on 2026-12-01. Keep this file in sync if the theme is edited again.

## functions.php
- Original: `functions.php.original`
- Appended: `crm-integration.php` (CRM settings page + Contact Form 7 → CRM lead forwarding, and the trip registration
  forwarding below)
- Settings: wp-admin → הגדרות → CRM (`options-general.php?page=earth-crm`): CRM address, `WEBHOOK_API_KEY`, form IDs to forward
- Appended: `facebook-domain-verification.php` (prints Meta's `facebook-domain-verification` meta tag in `<head>` via
  `wp_head`, for domain verification in Meta Business Manager). Keep it after verifying: Meta re-checks it.

## woocommerce/content-single-trip.php
Departure-dates table crashed the whole trip page ("critical error") when a product had a date row with an empty
departure date. Added one line after `$dateTime = DateTime::createFromFormat('d/m/Y', $departure_date);`:

```php
if ( ! $dateTime ) { continue; } // skip date rows with an empty / invalid departure date
```

To undo, delete that line.

## Contact Form 7
- Form 3698 "מתעניינים – עמוד טיול (CRM)": firstName, lastName, phone, consent. `skip_mail: on` (no admin email;
  the CRM notifies reps). Submissions are stored by the CF7 DB plugin and forwarded to the CRM.

## Products switched from the Smoove iframe to form 3698
Field "Form Or Iframe" (form 1) = Form, "Email Subscriptions Form 01 Form" = 3698:
3642, 3576, 3553, 3514, 3451, 3185, 3104, 2985, 2983, 2968, 2729, 2435, 2179, 2102, 2026.
The old Smoove iframe HTML is still stored in each product's iframe field (unused).

## Trip registration (checkout) → CRM
Part of `crm-integration.php`, using the same CRM address and API key (הגדרות → CRM, which also shows the last result):
- A script on the checkout page reports each step the visitor moves on to (it watches which `#book_form_N` is shown;
  nothing is sent from step 1 until "המשך" opens step 2, which carries the contact details) to `admin-ajax.php?action=earth_crm_checkout_step`, which adds the trip
  and date from the cart and forwards to the CRM's `/api/webhooks/checkout`. Passport fields are never sent with a step.
- The registration's token goes into a hidden `earth_crm_token` field and is saved on the order (`_earth_crm_token`).
- The order (with all traveler meta, passports included) is sent on `woocommerce_checkout_update_order_meta`
  (priority 99, after the theme saves the travelers) and on every `woocommerce_order_status_changed`.
- There is no WooCommerce webhook (WooCommerce → Settings → Advanced → Webhooks is empty): orders reach the CRM only
  through this code.
