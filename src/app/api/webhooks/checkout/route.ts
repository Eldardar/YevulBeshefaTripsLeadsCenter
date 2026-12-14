import { webhookHandler } from "@/lib/webhooks";
import { recordCheckoutOrder, recordCheckoutStep } from "@/lib/services/checkout-progress";

/**
 * The WordPress site's registration form, forwarded by the CRM integration in the theme's functions.php
 * (wordpress/crm-integration.php). Auth: x-api-key = WEBHOOK_API_KEY.
 * Body: { kind: "step", token, step, stepLabel, productName, departureDate, fields }
 *     | { kind: "order", token?, order }   (order in the WooCommerce REST shape, with its meta_data)
 */
export const POST = webhookHandler("checkout", async (body) => {
  if (body.kind === "order") return recordCheckoutOrder(body);
  if (body.kind === "step") return recordCheckoutStep(body);
  throw new Error("kind must be step or order");
});
