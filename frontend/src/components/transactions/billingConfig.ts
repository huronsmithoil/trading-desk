/**
 * Billing & ERP Odoo 19 Connection Flag.
 * Keep `BILLING_TEST_MODE = true` while finishing Odoo accounting permissions/webhooks.
 * When Odoo 19 ERP sync is enabled (`ODOO_SYNC_ENABLED=true`) and you are ready for production,
 * simply switch this flag to `false` to remove the test-mode preview banner without touching component logic.
 */
export const BILLING_TEST_MODE = true;
