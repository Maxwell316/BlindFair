import { CONTRACTS } from "@/lib/contracts";
import { addressUrl } from "@/lib/contracts/meta";
import { shortAddress } from "@/lib/format";

export function SiteFooter() {
  const pool = CONTRACTS.blindFairPool.address;
  const token = CONTRACTS.confidentialToken.address;

  return (
    <footer className="border-t border-line">
      <div className="mx-auto grid max-w-6xl gap-6 px-5 py-10 text-[0.8rem] text-ink-soft sm:grid-cols-3 sm:px-8">
        <div>
          <p className="font-[family-name:var(--font-display)] text-base text-ink">BlindFair</p>
          <p className="mt-1 max-w-xs">
            A confidential no-loss prize pool on Zama&rsquo;s FHEVM. Testnet only — bfUSD has no value.
          </p>
        </div>
        <div className="space-y-1">
          <p className="eyebrow eyebrow--plain">Contracts · Sepolia</p>
          <a className="mono block hover:text-royal" href={addressUrl(pool)} target="_blank" rel="noreferrer">
            Pool {shortAddress(pool)}
          </a>
          <a className="mono block hover:text-royal" href={addressUrl(token)} target="_blank" rel="noreferrer">
            bfUSD {shortAddress(token)}
          </a>
        </div>
        <div className="space-y-1">
          <p className="eyebrow eyebrow--plain">What stays public</p>
          <p>Depositor count · draw timing · prize size.</p>
          <p className="text-ink">
            What never does: every balance, every winning, the winner&rsquo;s identity until they claim.
          </p>
        </div>
      </div>
    </footer>
  );
}
