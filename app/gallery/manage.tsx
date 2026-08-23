import { runtimeLocaleTag } from "@/lib/runtimeLocale";

import { useRouter } from "expo-router";
import { Suspense, useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Canvas as R3FCanvas } from "@react-three/fiber/native";
const Canvas: any = R3FCanvas;
import { OrbitControls } from "@react-three/drei/native";
import { StudioEnvironment } from "@/components/3d/StudioEnvironment";
import { LocalizedText as Text } from "@/components/ui/LocalizedText";
import { LocalizedTextInput as TextInput } from "@/components/ui/LocalizedTextInput";

import { AppIcon } from "@/components/ui/AppIcon";
import { ActionButton } from "@/components/ui/ActionButton";
import { MarketHeader } from "@/components/ui/MarketHeader";
import { VehiclePhoto } from "@/components/ui/VehiclePhoto";
import { colors, radius, spacing } from "@/constants/theme";
import { haptics } from "@/lib/haptics";
import { sfx } from "@/lib/sound";
import { usePlayerStore } from "@/store/player";
import { useVehiclesByIds } from "@/hooks/useMarketData";
import { PlayerGallery } from "@/types/gallery";
import { formatPrice } from "@/data/mock";
import { useGalleryProfileMutations } from "@/hooks/api";
import { GalleryTiersPreview } from "@/components/gallery/GalleryTiersPreview";
import {
  GalleryBuilding,
  getGalleryTier,
} from "@/components/3d/GalleryBuilding";
import {
  galleryCustomizations,
  GalleryCustomizationId,
} from "@/data/galleryCustomizations";
import { logBackgroundError } from "@/lib/errors";
import { GALLERY_CREATION_COST } from "@/shared/economyConfig";

const themes: { value: PlayerGallery["theme"]; label: string }[] = [
  { value: "official", label: "Resmi" },
  { value: "midnight", label: "Gece" },
  { value: "heritage", label: "Miras" },
];
const GALLERY_COST = GALLERY_CREATION_COST;

export default function ManageGalleryScreen() {
  const router = useRouter();
  const player = usePlayerStore((state) => state.player);
  const {
    createGallery,
    updateGallery,
    migrateLegacyGalleryFlag,
    purchaseGalleryCustomization,
    toggleGalleryCustomization,
  } = useGalleryProfileMutations();
  const [name, setName] = useState(
    player.gallery?.name ?? `${player.displayName} Galeri`,
  );
  const [description, setDescription] = useState(
    player.gallery?.description ??
      "Seçkin araçlar, doğrulanmış geçmiş ve güvenilir ticaret.",
  );
  const [plateText, setPlateText] = useState(player.gallery?.plateText ?? "");
  const [logoText, setLogoText] = useState(player.gallery?.logoText ?? "SS");
  const [theme, setTheme] = useState<PlayerGallery["theme"]>(
    player.gallery?.theme ?? "official",
  );
  const [error, setError] = useState("");
  const [saveBusy, setSaveBusy] = useState(false);
  const [customizationBusy, setCustomizationBusy] = useState<string | null>(
    null,
  );
  const [previewCustomizationId, setPreviewCustomizationId] =
    useState<GalleryCustomizationId | null>(null);
  const [purchaseConfirmationId, setPurchaseConfirmationId] =
    useState<GalleryCustomizationId | null>(null);
  // Galeri düzenleme sekmeleri: her ekranda tek iş (buton kalabalığını önler).
  const [tab, setTab] = useState<"edit" | "store" | "showcase">("edit");
  const [rulesOpen, setRulesOpen] = useState(false);
  const [rulesAccepted, setRulesAccepted] = useState(false);
  const vehicles = useVehiclesByIds(player.showcaseVehicleIds);
  const showcaseVehicles = player.showcaseVehicleIds
    .slice(0, 3)
    .map((id) => vehicles.find((vehicle) => vehicle.id === id))
    .filter((vehicle) => vehicle !== undefined);

  useEffect(() => {
    if (player.gallery)
      migrateLegacyGalleryFlag({}).catch((error) =>
        logBackgroundError("gallery-migration", error),
      );
  }, [migrateLegacyGalleryFlag, player.gallery]);

  if (player.level < 10)
    return (
      <View style={styles.screen}>
        <MarketHeader title="Galeri Kur" compact onBack={() => router.back()} />
        <View style={styles.locked}>
          <AppIcon name="lock" size={32} color={colors.subtle} />
          <Text style={styles.lockedTitle}>Galeri Seviye 10’da açılır</Text>
          <Text style={styles.lockedText}>
            Oyun içi işlemlerle XP kazanarak galeri kurma hakkını açabilirsin.
          </Text>
        </View>
      </View>
    );

  const persistGallery = async () => {
    if (saveBusy) return;
    setError("");
    setSaveBusy(true);
    try {
      if (player.gallery)
        await updateGallery({ name, description, theme, plateText, logoText });
      else
        await createGallery({ name, description, theme, plateText, logoText });
      haptics.success();
      if (!player.gallery) { sfx.success(); }
      router.replace(`/gallery/${player.id}`);
    } catch (reason) {
      haptics.error();
      setError(
        reason instanceof Error ? reason.message : "Galeri kaydedilemedi.",
      );
    } finally {
      setSaveBusy(false);
    }
  };

  // Yeni galeri kurulurken kuralların kabulü zorunlu. Kabul edilmemişse kural ekranı açılır.
  const save = async () => {
    if (saveBusy) return;
    if (!player.gallery && !rulesAccepted) {
      setRulesOpen(true);
      return;
    }
    await persistGallery();
  };

  const acceptRulesAndCreate = async () => {
    setRulesAccepted(true);
    setRulesOpen(false);
    await persistGallery();
  };

  const handleCustomization = async (id: string, owned: boolean) => {
    if (customizationBusy) return false;
    setCustomizationBusy(id);
    setError("");
    try {
      if (owned) await toggleGalleryCustomization({ customizationId: id });
      else await purchaseGalleryCustomization({ customizationId: id });
      return true;
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Galeri eşyası güncellenemedi.",
      );
      return false;
    } finally {
      setCustomizationBusy(null);
    }
  };

  const hasGallery = Boolean(player.gallery);
  const showEdit = !hasGallery || tab === "edit";
  const showStore = hasGallery && tab === "store";
  const showShowcase = hasGallery && tab === "showcase";

  const purchaseConfirmation = galleryCustomizations.find(
    (item) => item.id === purchaseConfirmationId,
  );
  const purchaseBalanceInsufficient =
    purchaseConfirmation !== undefined &&
    player.balance < purchaseConfirmation.price;

  return (
    <View style={styles.screen}>
      <MarketHeader
        title={player.gallery ? "Galerim" : "Galeri Kur"}
        compact
        onBack={() => router.back()}
      />
      {hasGallery ? (
        <View style={styles.tabBar}>
          {(
            [
              { id: "edit", label: "Düzenle", icon: "settings" },
              { id: "store", label: "Mağaza", icon: "rare" },
              { id: "showcase", label: "Vitrin", icon: "car" },
            ] as const
          ).map((item) => (
            <Pressable
              key={item.id}
              accessibilityLabel={`${item.label} sekmesi`}
              onPress={() => setTab(item.id)}
              style={[styles.tabItem, tab === item.id && styles.tabItemActive]}
            >
              <AppIcon
                name={item.icon}
                size={16}
                color={tab === item.id ? colors.brandBlue : colors.subtle}
              />
              <Text
                style={[styles.tabText, tab === item.id && styles.tabTextActive]}
              >
                {item.label}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <ScrollView contentContainerStyle={styles.content}>
        {showEdit && (
          <>
        <View
          style={[
            styles.preview,
            theme === "midnight" && styles.previewMidnight,
            theme === "heritage" && styles.previewHeritage,
          ]}
        >
          <View style={styles.logo}>
            <Text style={styles.logoText}>{logoText || "SS"}</Text>
          </View>
          <Text style={styles.previewName}>{name || "Galeri Adı"}</Text>
          <Text style={styles.previewOwner}>
            {player.displayName} · Seviye {player.level}
          </Text>
        </View>
        <Text style={styles.label}>GALERİ ADI</Text>
        <TextInput
          accessibilityLabel="Galeri adı"
          value={name}
          onChangeText={setName}
          maxLength={30}
          style={styles.input}
        />
        <Text style={styles.counter}>{name.length}/30</Text>
        <Text style={styles.label}>LOGO MONOGRAMI</Text>
        <TextInput
          accessibilityLabel="Galeri logo monogramı"
          value={logoText}
          onChangeText={(value) =>
            setLogoText(
              value
                .replace(/[^a-zA-ZçÇğĞıİöÖşŞüÜ]/g, "")
                .slice(0, 2)
                .toLocaleUpperCase(runtimeLocaleTag()),
            )
          }
          maxLength={2}
          autoCapitalize="characters"
          style={styles.input}
        />
        <Text style={styles.counter}>{logoText.length}/2</Text>
        <Text style={styles.label}>PLAKA YAZISI (OPSİYONEL)</Text>
        <TextInput
          accessibilityLabel="Plaka yazısı"
          value={plateText}
          onChangeText={setPlateText}
          maxLength={8}
          autoCapitalize="characters"
          style={styles.input}
          placeholder={name.substring(0, 8).toUpperCase() || "Örn: SPEED"}
        />
        <Text style={styles.counter}>{plateText.length}/8</Text>
        <Text style={styles.label}>KISA AÇIKLAMA</Text>
        <TextInput
          accessibilityLabel="Galeri açıklaması"
          value={description}
          onChangeText={setDescription}
          maxLength={120}
          multiline
          style={[styles.input, styles.description]}
        />
        <Text style={styles.counter}>{description.length}/120</Text>
        <Text style={styles.label}>GALERİ TEMASI</Text>
        <View style={styles.themes}>
          {themes.map((item) => (
            <Pressable
              accessibilityLabel={`${item.label} galeri teması`}
              key={item.value}
              onPress={() => setTheme(item.value)}
              style={[styles.theme, theme === item.value && styles.themeActive]}
            >
              <Text
                style={[
                  styles.themeText,
                  theme === item.value && styles.themeTextActive,
                ]}
              >
                {item.label}
              </Text>
            </Pressable>
          ))}
        </View>
          </>
        )}

        {(showStore || !hasGallery) && (
          <GalleryTiersPreview currentTier={getGalleryTier(player.level)} />
        )}
        {showStore ? (
          <>
            <Text style={styles.storeTitle}>GALERİ ÖZELLEŞTİRME MAĞAZASI</Text>
            <Text style={styles.storeDescription}>
              Satın aldığın kozmetikleri istediğin zaman açıp kapatabilirsin.
              Oyun avantajı sağlamaz.
            </Text>
            <View style={styles.storeGrid}>
              {galleryCustomizations.map((item) => {
                const owned =
                  player.gallery?.ownedCustomizationIds?.includes(item.id) ??
                  false;
                const equipped =
                  player.gallery?.equippedCustomizationIds?.includes(item.id) ??
                  false;
                const tierLocked =
                  getGalleryTier(player.level) < item.minimumTier;
                return (
                  <View
                    key={item.id}
                    style={[
                      styles.storeCard,
                      equipped && styles.storeCardActive,
                    ]}
                  >
                    <View style={styles.storeTop}>
                      <View style={styles.storeIcon}>
                        <AppIcon
                          name={
                            item.category === "İç Tasarım"
                              ? "settings"
                              : item.category === "Bina"
                                ? "document"
                                : "rare"
                          }
                          size={20}
                          color={
                            equipped ? colors.primaryDark : colors.brandBlue
                          }
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.storeItemTitle}>{item.title}</Text>
                        <Text style={styles.storeCategory}>
                          {item.category} · Tier {item.minimumTier}+
                        </Text>
                      </View>
                      {equipped ? (
                        <Text style={styles.equippedBadge}>KULLANILIYOR</Text>
                      ) : null}
                    </View>
                    <Text style={styles.storeItemDescription}>
                      {item.description}
                    </Text>
                    <View style={styles.storeBottom}>
                      <Text style={styles.storePrice}>
                        {owned ? "SATIN ALINDI" : formatPrice(item.price)}
                      </Text>
                      <View style={styles.storeActions}>
                        <Pressable
                          accessibilityLabel={`${item.title} ön izlemesi`}
                          onPress={() => setPreviewCustomizationId(item.id)}
                          style={styles.previewButton}
                        >
                          <AppIcon
                            name="search"
                            size={14}
                            color={colors.brandBlue}
                          />
                          <Text style={styles.previewButtonText}>ÖN İZLE</Text>
                        </Pressable>
                        <Pressable
                          disabled={tierLocked || customizationBusy === item.id}
                          onPress={() => {
                            if (owned) void handleCustomization(item.id, true);
                            else setPurchaseConfirmationId(item.id);
                          }}
                          style={[
                            styles.storeButton,
                            (tierLocked || customizationBusy === item.id) &&
                              styles.buttonDisabled,
                          ]}
                        >
                          <Text style={styles.storeButtonText}>
                            {tierLocked
                              ? `TIER ${item.minimumTier} GEREKLİ`
                              : owned
                                ? equipped
                                  ? "KALDIR"
                                  : "KULLAN"
                                : "SATIN AL"}
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  </View>
                );
              })}
            </View>
          </>
        ) : null}

        {showShowcase && (
          <View style={styles.showcasePanel}>
            <Text style={styles.storeTitle}>VİTRİN ARAÇLARI</Text>
            <Text style={styles.storeDescription}>
              Galerinin ön yüzünde sergilenen araçlar. Sıralamayı ve seçimi
              düzenleyebilirsin.
            </Text>
            {showcaseVehicles.length ? (
              <View style={styles.showcaseGrid}>
                {showcaseVehicles.map((vehicle) => (
                  <View key={vehicle.id} style={styles.showcaseCard}>
                    <VehiclePhoto
                      photoUrls={vehicle.photoUrls}
                      label={vehicle.categoryLabel}
                      style={styles.showcaseThumb}
                    />
                    <Text style={styles.showcaseName} numberOfLines={1}>
                      {vehicle.brand} {vehicle.model}
                    </Text>
                  </View>
                ))}
              </View>
            ) : (
              <View style={styles.showcaseEmpty}>
                <AppIcon name="car" size={26} color={colors.subtle} />
                <Text style={styles.showcaseEmptyText}>
                  Henüz vitrin aracı seçmedin.
                </Text>
              </View>
            )}
            <ActionButton
              accessibilityLabel="Vitrin araçlarını yönet"
              label="Vitrin Araçlarını Yönet"
              icon="car"
              onPress={() => router.push("/profile/showcase")}
              style={styles.button}
            />
          </View>
        )}

        {showEdit && (
          <>
        {player.gallery ? (
          <Pressable
            accessibilityLabel="Galeri kontrol merkezini aç"
            onPress={() => router.push("/gallery/dashboard")}
            style={styles.manageLink}
          >
            <AppIcon name="document" size={18} color={colors.brandBlue} />
            <Text style={styles.manageLinkText}>
              Kontrol merkezini aç · analiz ve toplu yönetim
            </Text>
            <AppIcon name="right" size={14} color={colors.subtle} />
          </Pressable>
        ) : null}

        {!player.gallery ? (
          <View style={styles.costCard}>
            <View style={styles.costRow}>
              <Text style={styles.costLabel}>GALERİ KURULUM ÜCRETİ</Text>
              <Text style={styles.costValue}>{formatPrice(GALLERY_COST)}</Text>
            </View>
            <View style={styles.costRow}>
              <Text style={styles.costMeta}>Mevcut bakiye</Text>
              <Text style={styles.costMeta}>{formatPrice(player.balance)}</Text>
            </View>
            <View style={styles.costRow}>
              <Text style={styles.costMeta}>İşlem sonrası</Text>
              <Text
                style={[
                  styles.costMeta,
                  player.balance < GALLERY_COST && styles.costDanger,
                ]}
              >
                {formatPrice(Math.max(0, player.balance - GALLERY_COST))}
              </Text>
            </View>
          </View>
        ) : null}
        <View style={styles.notice}>
          <AppIcon name="shield" size={18} color={colors.brandBlue} />
          <Text style={styles.noticeText}>
            Galeri avantajları kapasite, güven, analiz ve yönetim kolaylığı
            sağlar; doğrudan para veya sıralama satın almaz.
          </Text>
        </View>
        {error ? (
          <View style={styles.error}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}
        <ActionButton
          accessibilityLabel="Galeriyi kaydet"
          label={
            player.gallery
              ? "Değişiklikleri Kaydet"
              : !player.gallery && player.balance < GALLERY_COST
                ? "Bakiye Yetersiz"
                : `${formatPrice(GALLERY_COST)} · Galeriyi Kur`
          }
          icon="gallery"
          busy={saveBusy}
          disabled={
            saveBusy || (!player.gallery && player.balance < GALLERY_COST)
          }
          onPress={save}
          style={styles.button}
        />
          </>
        )}
      </ScrollView>
      <Modal visible={rulesOpen} transparent animationType="fade" onRequestClose={() => setRulesOpen(false)}>
        <View style={styles.rulesOverlay}>
          <View style={styles.rulesDialog}>
            <Text style={styles.rulesTitle}>Galeri kurmadan önce kuralları kabul et</Text>
            <ScrollView style={styles.rulesScroll}>
              <GalleryRule number="1" text="Galeri kurulumu tek seferlik oyun içi sanal bakiyeyle ödenir; gerçek para, satın alma veya reklam gerekmez." />
              <GalleryRule number="2" text="Galeri; kapasite, güven puanı, analiz ve yönetim kolaylığı sağlar. Doğrudan para, sıralama veya kazanç satın almaz." />
              <GalleryRule number="3" text="Galeri adı, açıklaması, logosu ve vitrini; hakaret, yanıltıcı içerik, telif ihlali veya uygunsuz materyal içeremez." />
              <GalleryRule number="4" text="Galeriyi işletmek haftalık sanal işletme gideri (bakiyeden düşülür) gerektirir; bu, oyun ekonomisinin bir parçasıdır." />
              <GalleryRule number="5" text="Konsinye ve alım işlemlerinde ilan edilen komisyon ve koşullara uyulur; kötüye kullanım moderasyonla sınırlanabilir." />
              <GalleryRule number="6" text="Kurallara aykırı içerik veya davranış tespitinde galeri içeriği kaldırılabilir veya galeri kapatılabilir." />
            </ScrollView>
            <ActionButton accessibilityLabel="Kuralları kabul et ve galeriyi kur" label="Kuralları kabul et ve kur" icon="gallery" busy={saveBusy} onPress={acceptRulesAndCreate} style={styles.button} />
            <Pressable accessibilityLabel="Vazgeç" onPress={() => setRulesOpen(false)} style={styles.rulesCancel}><Text style={styles.rulesCancelText}>Vazgeç</Text></Pressable>
          </View>
        </View>
      </Modal>
      <Modal
        visible={previewCustomizationId !== null}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setPreviewCustomizationId(null)}
      >
        <View style={styles.previewModal}>
          <View style={styles.previewModalHeader}>
            <View style={styles.previewModalTitles}>
              <Text style={styles.previewModalEyebrow}>SATIN ALMADAN ÖNCE</Text>
              <Text style={styles.previewModalTitle}>
                {galleryCustomizations.find(
                  (item) => item.id === previewCustomizationId,
                )?.title ?? "Galeri Ön İzlemesi"}
              </Text>
            </View>
            <Pressable
              accessibilityLabel="Ön izlemeyi kapat"
              onPress={() => setPreviewCustomizationId(null)}
              style={styles.previewClose}
            >
              <AppIcon name="close" size={20} color={colors.ink} />
            </Pressable>
          </View>
          <View style={styles.previewCanvas}>
            {/* 3D devre dışı
            <Canvas camera={{ position: [-11, 7, 14], fov: 48 }} dpr={[1, 1.5]}>
              <color attach="background" args={["#DDE3E7"]} />
              <ambientLight intensity={1.1} />
              <directionalLight position={[7, 11, 8]} intensity={2.2} />
              <Suspense fallback={null}>
                <GalleryBuilding
                  tier={getGalleryTier(player.level)}
                  name={name || player.gallery?.name || "Galeri"}
                  monogram={logoText || player.gallery?.logoText}
                  customizationIds={Array.from(
                    new Set([
                      ...(player.gallery?.equippedCustomizationIds ?? []),
                      ...(previewCustomizationId
                        ? [previewCustomizationId]
                        : []),
                    ]),
                  )}
                />
                <StudioEnvironment />
              </Suspense>
              <OrbitControls
                target={[0, 1.5, -7]}
                enablePan={false}
                enableZoom
                minDistance={8}
                maxDistance={24}
                maxPolarAngle={Math.PI / 2.05}
              />
            </Canvas> */}
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#DDE3E7' }}>
              <AppIcon name="building" size={64} color="rgba(0,0,0,0.1)" />
              <Text style={{color: 'rgba(0,0,0,0.3)', marginTop: 8, fontSize: 12}}>3D Görünüm Kapalı</Text>
            </View>
          </View>
          <View style={styles.previewHelp}>
            <AppIcon name="info" size={16} color={colors.brandBlue} />
            <Text style={styles.previewHelpText}>
              Parmağınla döndür, yakınlaştır ve farklı açılardan incele. Bu
              ekran satın alma yapmaz.
            </Text>
          </View>
          <Pressable
            onPress={() => setPreviewCustomizationId(null)}
            style={styles.previewDone}
          >
            <Text style={styles.previewDoneText}>MAĞAZAYA DÖN</Text>
          </Pressable>
        </View>
      </Modal>
      <Modal
        visible={purchaseConfirmationId !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPurchaseConfirmationId(null)}
      >
        <View style={styles.confirmBackdrop}>
          <View style={styles.confirmCard}>
            <View style={styles.confirmIcon}>
              <AppIcon name="shield" size={24} color={colors.brandBlue} />
            </View>
            <Text style={styles.confirmEyebrow}>SATIN ALMA ONAYI</Text>
            <Text style={styles.confirmTitle}>
              {purchaseConfirmation?.title ?? "Galeri eşyası"}
            </Text>
            <Text style={styles.confirmDescription}>
              Bu eşya satın alındıktan sonra galeri envanterine kalıcı olarak
              eklenir.
            </Text>
            {(() => {
              const price = purchaseConfirmation?.price ?? 0;
              return (
                <View style={styles.confirmSummary}>
                  <View style={styles.confirmRow}>
                    <Text style={styles.confirmLabel}>Eşya bedeli</Text>
                    <Text style={styles.confirmPrice}>
                      -{formatPrice(price)}
                    </Text>
                  </View>
                  <View style={styles.confirmRow}>
                    <Text style={styles.confirmLabel}>Mevcut bakiye</Text>
                    <Text style={styles.confirmValue}>
                      {formatPrice(player.balance)}
                    </Text>
                  </View>
                  <View style={styles.confirmDivider} />
                  <View style={styles.confirmRow}>
                    <Text style={styles.confirmLabelStrong}>İşlem sonrası</Text>
                    <Text style={styles.confirmBalance}>
                      {formatPrice(Math.max(0, player.balance - price))}
                    </Text>
                  </View>
                </View>
              );
            })()}
            <View style={styles.confirmActions}>
              <Pressable
                disabled={customizationBusy !== null}
                onPress={() => setPurchaseConfirmationId(null)}
                style={styles.confirmCancel}
              >
                <Text style={styles.confirmCancelText}>VAZGEÇ</Text>
              </Pressable>
              <Pressable
                disabled={
                  customizationBusy !== null || purchaseBalanceInsufficient
                }
                onPress={async () => {
                  if (!purchaseConfirmationId) return;
                  const completed = await handleCustomization(
                    purchaseConfirmationId,
                    false,
                  );
                  if (completed) setPurchaseConfirmationId(null);
                }}
                style={[
                  styles.confirmPurchase,
                  (customizationBusy !== null || purchaseBalanceInsufficient) &&
                    styles.buttonDisabled,
                ]}
              >
                <Text style={styles.confirmPurchaseText}>
                  {customizationBusy !== null
                    ? "İŞLENİYOR..."
                    : purchaseBalanceInsufficient
                      ? "BAKİYE YETERSİZ"
                      : "SATIN ALMAYI ONAYLA"}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function GalleryRule({ number, text }: { number: string; text: string }) {
  return (
    <View style={styles.ruleRow}>
      <View style={styles.ruleBadge}><Text style={styles.ruleBadgeText}>{number}</Text></View>
      <Text style={styles.ruleText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  rulesOverlay: { flex: 1, backgroundColor: 'rgba(6,12,18,0.55)', alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  rulesDialog: { width: '100%', maxWidth: 460, maxHeight: '82%', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing.lg },
  rulesTitle: { color: colors.ink, fontSize: 14, fontWeight: '900', marginBottom: spacing.sm },
  rulesScroll: { maxHeight: 320, marginBottom: spacing.sm },
  ruleRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.sm },
  ruleBadge: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue },
  ruleBadgeText: { color: colors.surface, fontSize: 9, fontWeight: '900' },
  ruleText: { flex: 1, color: colors.muted, fontSize: 10, lineHeight: 15 },
  rulesCancel: { alignItems: 'center', paddingVertical: 10, marginTop: 6 },
  rulesCancelText: { color: colors.muted, fontSize: 11, fontWeight: '800' },
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  tabBar: {
    flexDirection: "row",
    gap: spacing.xs,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  tabItem: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.background,
  },
  tabItemActive: { backgroundColor: "#EAF2F8" },
  tabText: { color: colors.subtle, fontSize: 12, fontWeight: "700" },
  tabTextActive: { color: colors.brandBlue },
  showcasePanel: { gap: spacing.sm },
  showcaseGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  showcaseCard: { width: "31%" },
  showcaseThumb: {
    width: "100%",
    height: 84,
    borderRadius: radius.md,
  },
  showcaseName: {
    color: colors.text,
    fontSize: 11,
    fontWeight: "600",
    marginTop: 4,
  },
  showcaseEmpty: {
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.xl,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  showcaseEmptyText: { color: colors.muted, fontSize: 12 },
  preview: {
    alignItems: "center",
    padding: spacing.xxl,
    borderTopWidth: 3,
    borderTopColor: colors.primary,
    backgroundColor: colors.brandBlue,
  },
  previewMidnight: { backgroundColor: "#25202B" },
  previewHeritage: { backgroundColor: "#5B4931" },
  logo: {
    width: 54,
    height: 54,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: colors.primary,
    backgroundColor: colors.ink,
  },
  logoText: { color: colors.primary, fontSize: 14, fontWeight: "900" },
  previewName: {
    color: colors.surface,
    fontSize: 17,
    fontWeight: "900",
    marginTop: spacing.md,
  },
  previewOwner: { color: "#D7E3E9", fontSize: 8, marginTop: 4 },
  label: {
    color: colors.muted,
    fontSize: 8,
    fontWeight: "800",
    letterSpacing: 0.7,
    marginTop: spacing.xl,
    marginBottom: 6,
  },
  input: {
    height: 46,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    color: colors.ink,
    fontSize: 11,
  },
  description: { height: 86, paddingTop: spacing.md, textAlignVertical: "top" },
  counter: {
    color: colors.subtle,
    fontSize: 7,
    textAlign: "right",
    marginTop: 3,
  },
  themes: { flexDirection: "row", gap: spacing.sm },
  theme: {
    flex: 1,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  themeActive: { borderColor: colors.brandBlue, backgroundColor: "#EEF5F8" },
  themeText: { color: colors.muted, fontSize: 9, fontWeight: "700" },
  themeTextActive: { color: colors.brandBlue },
  notice: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginTop: spacing.xl,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: "#CADCE5",
    backgroundColor: "#F4F8FA",
  },
  noticeText: { flex: 1, color: colors.muted, fontSize: 8, lineHeight: 13 },
  error: {
    marginTop: spacing.sm,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: "#E8BABA",
    backgroundColor: "#FFF5F5",
  },
  errorText: { color: colors.danger, fontSize: 9 },
  button: {
    marginTop: spacing.xl,
  },
  buttonDisabled: { opacity: 0.45 },
  costCard: {
    marginTop: spacing.xl,
    padding: spacing.lg,
    borderLeftWidth: 3,
    borderLeftColor: colors.primary,
    backgroundColor: colors.surface,
  },
  costRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 6,
  },
  costLabel: {
    color: colors.muted,
    fontSize: 8,
    fontWeight: "900",
    letterSpacing: 0.6,
  },
  costValue: { color: colors.brandBlue, fontSize: 16, fontWeight: "900" },
  costMeta: { color: colors.muted, fontSize: 9 },
  costDanger: { color: colors.danger, fontWeight: "800" },
  manageLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.xl,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: "#CADCE5",
    backgroundColor: "#F4F8FA",
  },
  manageLinkText: {
    flex: 1,
    color: colors.ink,
    fontSize: 10,
    fontWeight: "800",
  },
  locked: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xxxl,
  },
  lockedTitle: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: "800",
    marginTop: spacing.md,
  },
  lockedText: {
    color: colors.muted,
    fontSize: 9,
    textAlign: "center",
    marginTop: 5,
  },
  storeTitle: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: "900",
    marginTop: spacing.xxl,
  },
  storeDescription: {
    color: colors.muted,
    fontSize: 11,
    lineHeight: 17,
    marginTop: 4,
  },
  storeGrid: { gap: spacing.sm, marginTop: spacing.md },
  storeCard: {
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  storeCardActive: { borderColor: "#D4AD00", backgroundColor: "#FFFBE8" },
  storeTop: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  storeIcon: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#EEF5F8",
  },
  storeItemTitle: { color: colors.ink, fontSize: 13, fontWeight: "900" },
  storeCategory: { color: colors.muted, fontSize: 10, marginTop: 3 },
  equippedBadge: { color: "#765D00", fontSize: 9, fontWeight: "900" },
  storeItemDescription: {
    color: colors.muted,
    fontSize: 11,
    lineHeight: 17,
    marginTop: spacing.sm,
  },
  storeBottom: {
    minHeight: 44,
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  storePrice: { color: colors.brandBlue, fontSize: 12, fontWeight: "900" },
  storeActions: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  previewButton: {
    flex: 1,
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    borderWidth: 1,
    borderColor: colors.brandBlue,
    backgroundColor: colors.surface,
  },
  previewButtonText: {
    color: colors.brandBlue,
    fontSize: 9,
    fontWeight: "900",
  },
  storeButton: {
    flex: 1,
    minHeight: 40,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.sm,
    backgroundColor: colors.brandBlue,
  },
  storeButtonText: { color: colors.surface, fontSize: 9, fontWeight: "900" },
  previewModal: { flex: 1, backgroundColor: colors.background },
  previewModalHeader: {
    minHeight: 76,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  previewModalTitles: { flex: 1 },
  previewModalEyebrow: {
    color: colors.primaryDark,
    fontSize: 8,
    fontWeight: "900",
    letterSpacing: 0.7,
  },
  previewModalTitle: {
    color: colors.ink,
    fontSize: 18,
    fontWeight: "900",
    marginTop: 3,
  },
  previewClose: {
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
  },
  previewCanvas: { flex: 1, minHeight: 360, backgroundColor: "#DDE3E7" },
  previewHelp: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    margin: spacing.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: "#CADCE5",
    backgroundColor: "#F4F8FA",
  },
  previewHelpText: {
    flex: 1,
    color: colors.muted,
    fontSize: 10,
    lineHeight: 15,
  },
  previewDone: {
    height: 50,
    alignItems: "center",
    justifyContent: "center",
    marginHorizontal: spacing.lg,
    marginBottom: spacing.lg,
    backgroundColor: colors.brandBlue,
  },
  previewDoneText: { color: colors.surface, fontSize: 11, fontWeight: "900" },
  confirmBackdrop: {
    flex: 1,
    justifyContent: "center",
    padding: spacing.lg,
    backgroundColor: "rgba(0,0,0,0.68)",
  },
  confirmCard: {
    padding: spacing.xl,
    borderTopWidth: 4,
    borderTopColor: colors.primary,
    backgroundColor: colors.surface,
  },
  confirmIcon: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#CADCE5",
    backgroundColor: "#F4F8FA",
  },
  confirmEyebrow: {
    color: colors.primaryDark,
    fontSize: 8,
    fontWeight: "900",
    letterSpacing: 0.8,
    marginTop: spacing.lg,
  },
  confirmTitle: {
    color: colors.ink,
    fontSize: 19,
    fontWeight: "900",
    marginTop: 4,
  },
  confirmDescription: {
    color: colors.muted,
    fontSize: 10,
    lineHeight: 16,
    marginTop: spacing.sm,
  },
  confirmSummary: {
    marginTop: spacing.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  confirmRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 28,
  },
  confirmLabel: { color: colors.muted, fontSize: 10 },
  confirmLabelStrong: { color: colors.ink, fontSize: 10, fontWeight: "900" },
  confirmPrice: { color: colors.danger, fontSize: 12, fontWeight: "900" },
  confirmValue: { color: colors.ink, fontSize: 11, fontWeight: "700" },
  confirmBalance: { color: colors.success, fontSize: 13, fontWeight: "900" },
  confirmDivider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: spacing.xs,
  },
  confirmActions: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  confirmCancel: {
    flex: 1,
    height: 46,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  confirmCancelText: { color: colors.ink, fontSize: 10, fontWeight: "900" },
  confirmPurchase: {
    flex: 1.7,
    height: 46,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.brandBlue,
  },
  confirmPurchaseText: {
    color: colors.surface,
    fontSize: 9,
    fontWeight: "900",
  },
});
