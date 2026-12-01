# Deploy and rollback

## Cashfree Pay online (take down / bring back)

1. **Vercel env kill** — set `ONLINE_CHECKOUT_ENABLED=false` (also accepts `0` / `off` / `no`) and redeploy.  
   Members lose **Pay online**; **UPI PhonePe** and **Pay Via Alternative Method** stay.  
   Admin → Remittance proofs shows the kill notice; the Offer online checkout checkbox cannot turn Cashfree back on until the env is cleared.

2. **Bring Cashfree back** — remove `ONLINE_CHECKOUT_ENABLED` or set it to `true`, redeploy, then enable **Offer online checkout** (requires Cashfree keys).

3. **Admin toggle alone** — without the env kill, unchecking **Offer online checkout** on Remittance proofs also hides Pay online for members.

## Bank statement feature (no redeploy)

While testing **Receivables → bank statement** reconciliation:

1. **Admin toggle** — on `/admin/receivables`, uncheck **Bank statement upload & match**.  
   Upload and apply APIs return 403 until you turn it back on.

2. **Vercel env kill switch** — set `BANK_STATEMENT_RECONCILE_ENABLED=false` on the project and redeploy (or save env only if your plan supports runtime env).  
   The admin toggle is disabled while this env is set.

3. **Database migration** — `20261120140000_bank_statement_reconcile_flag.sql` adds the toggle column (default **on**).  
   Apply in Supabase SQL Editor if the checkbox cannot be saved.

4. **Include paid lines (testing)** — `20261120170000_bank_statement_include_closed.sql` enables the Receivables checkbox  
   “Statement match includes paid lines”. Leave **off** in production; use only while validating matches.

This does **not** undo mark-paid actions already applied from a statement — use **Mark unpaid** on receivable lines or proof rejection if you settled by mistake.

## Whole-site rollback (Vercel)

From the repo root (Vercel CLI logged in):

```bash
npm run deploy:list    # recent production deployments
npm run deploy:rollback   # promote previous production deployment
```

Or in the [Vercel dashboard](https://vercel.com): **Deployments** → pick an older **Production** deployment → **⋯** → **Promote to Production**.

Forward again:

```bash
npm run deploy:prod
```

Production site for this project: **https://www.sfsalumnis.com**

## Git

Production deploys from CLI upload the **local folder**. For reproducible rollbacks, commit before `npm run deploy:prod` and note the deployment id in Vercel.