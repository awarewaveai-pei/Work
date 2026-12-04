// 點數與合約 (blueprint §15.4, U10): reached as portal.aware-wave.com/wallet (nginx rewrite, as /launcher). Data is only
// GET /portal/api/account. The 購買點數 link (the credit-pack category) is computed here from config (lib/portal/hosts) and drawn only when
// canTopUp (aware-wave.com's seller_sites row is active).
import { buyCreditsUrl } from "@/lib/portal/hosts";
import { canTopUp } from "@/lib/portal/can-top-up";
import { PRODUCTS } from "@/lib/portal/products";
import { WalletView } from "./WalletView";

export const dynamic = "force-dynamic";

export default async function PortalWalletPage() {
  return <WalletView topUpUrl={buyCreditsUrl()} canTopUp={await canTopUp()} productNames={Object.fromEntries(PRODUCTS.map((p) => [p.key, p.name]))} />;
}
