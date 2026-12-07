import { Dices } from "lucide-react";
import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { t } from "@/strings";

/**
 * A temporary password field, shown in clear text: the admin has to read it out to the borrower.
 * The dice button fills in a random one.
 */
export function TempPasswordInput({
  onGenerate,
  ...props
}: Omit<ComponentProps<typeof Input>, "type"> & { onGenerate: (password: string) => void }) {
  return (
    <div className="flex gap-2">
      <Input {...props} type="text" autoComplete="off" spellCheck={false} className="font-mono" />
      <Button type="button" variant="outline" onClick={() => onGenerate(generateTempPassword())}>
        <Dices aria-hidden />
        {t.borrowers.generate}
      </Button>
    </div>
  );
}

const TEMP_PASSWORD_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

/** A random temporary password without look-alike characters (0/o, 1/l/i), easy to read out over the phone. */
export function generateTempPassword(length = 10): string {
  const n = TEMP_PASSWORD_ALPHABET.length;
  // Reject bytes past the last whole multiple of n, so every character is equally likely.
  const limit = 256 - (256 % n);
  let out = "";
  while (out.length < length) {
    for (const b of crypto.getRandomValues(new Uint8Array(length * 2))) {
      if (b < limit && out.length < length) out += TEMP_PASSWORD_ALPHABET[b % n];
    }
  }
  return out;
}
