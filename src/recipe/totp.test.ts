import { describe, expect, it } from "vitest";
import { parseTotpSecret, totp } from "./totp.ts";

// RFC 6238, Anhang B: Schlüssel "12345678901234567890", SHA1, 8 Ziffern
const rfcSecret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

describe("TOTP", () => {
  it("rechnet die Testwerte aus RFC 6238", () => {
    const key = parseTotpSecret(rfcSecret);
    expect(totp(key, 59_000, 8)).toBe("94287082");
    expect(totp(key, 1_111_111_109_000, 8)).toBe("07081804");
    expect(totp(key, 2_000_000_000_000, 8)).toBe("69279037");
    expect(totp(key, 59_000)).toBe("287082");
  });

  it("nimmt Leerzeichen, Kleinbuchstaben und otpauth-URIs", () => {
    const plain = parseTotpSecret(rfcSecret);
    expect(parseTotpSecret("gezd gnbv gy3t qojq gezd gnbv gy3t qojq")).toEqual(plain);
    expect(parseTotpSecret(`otpauth://totp/GitHub:name?secret=${rfcSecret}&issuer=GitHub`)).toEqual(
      plain,
    );
  });

  it("weist Unsinn ab", () => {
    expect(() => parseTotpSecret("123456")).toThrow("Base32");
    expect(() => parseTotpSecret("")).toThrow();
  });
});
