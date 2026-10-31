import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const occurrences = (source: string, value: string) => source.split(value).length - 1;

describe("profil kısayol sahipliği", () => {
  const profile = readFileSync("app/(tabs)/profile.tsx", "utf8");
  const header = readFileSync("components/ui/MarketHeader.tsx", "utf8");
  const settings = readFileSync("app/settings.tsx", "utf8");
  const accountDeletionDialog = readFileSync("components/account/account-deletion-dialog.tsx", "utf8");

  it("Garajım ve İlanlarım üst sayaçlarda birer kez erişilebilir kalır", () => {
    expect(occurrences(profile, 'router.push("/inventory")')).toBe(1);
    expect(occurrences(profile, 'router.push("/my-listings")')).toBe(1);
    expect(profile).toContain('label={player.gallery ? "Araç Stoku" : "Garajım"}');
    expect(profile).toContain('label="İlanlarım"');
  });

  it("genel başlık kısayollarını profil listesinde yeniden oluşturmaz", () => {
    expect(profile).not.toContain('router.push("/watchlist")');
    expect(profile).not.toContain('router.push("/store"');
    expect(profile).not.toContain('router.push("/rewards")');
    expect(profile).not.toContain('router.push("/notifications")');
    expect(header).toContain("navigateTo('/watchlist')");
    expect(header).toContain("navigateTo('/store')");
    expect(header).toContain("navigateTo('/rewards')");
    expect(header).toContain("navigateTo('/notifications')");
  });

  it("Ayarlar için profil içinde tek giriş bırakır", () => {
    expect(occurrences(profile, 'router.push("/settings"')).toBe(1);
    expect(profile).toContain('title="Ayarlar"');
  });

  it("hesap ve yardım işlemlerini yalnızca Ayarlar altında toplar", () => {
    for (const route of ["/blocked", "/my-reports", "/support", "/legal"]) {
      expect(profile).not.toContain(`router.push("${route}`);
      expect(settings).toContain(`router.push('${route}`);
    }
    expect(profile).not.toContain("Çıkış Yap");
    expect(profile).not.toContain("Hesabımı Sil");
    expect(settings).toContain("Çıkış Yap");
    expect(settings).toContain("Hesabımı Sil");
  });

  it("profil düzenlemeyi Ayarlar içinde tek girişte gösterir", () => {
    expect(occurrences(settings, "router.push('/profile/edit')")).toBe(1);
  });

  it("hesap silme onayını klavyeye duyarlı ortak iletişim kutusunda korur", () => {
    expect(settings).toContain("AccountDeletionDialog");
    expect(accountDeletionDialog).toContain("KeyboardSafeForm");
    expect(accountDeletionDialog).toContain('const DELETE_CONFIRMATION = "HESABIMI SİL"');
    expect(accountDeletionDialog).toContain("confirmation !== DELETE_CONFIRMATION");
  });

  it("profil ve Ayarlar dar ekran ile büyük yazıya uyum sağlar", () => {
    expect(profile).toContain("useWindowDimensions");
    expect(profile).toContain("preferredFontScale >= 1.3");
    expect(profile).toContain('contentInsetAdjustmentBehavior="automatic"');
    expect(profile).toContain("financeCardCompact");
    expect(settings).toContain("useWindowDimensions");
    expect(settings).toContain("compactLayout && styles.segmentsCompact");
    expect(settings).toContain("hideActions");
  });

  it("etkileşimleri erişilebilir roller ve durumlarla açıklar", () => {
    expect(profile).toContain('accessibilityRole="button"');
    expect(settings).toContain('accessibilityRole="radio"');
    expect(settings).toContain("accessibilityState={{ checked: fontScale === scale }}");
    expect(accountDeletionDialog).toContain('accessibilityRole="alert"');
  });
});
