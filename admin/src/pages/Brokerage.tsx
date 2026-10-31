import { useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import {
  makeFunctionReference,
  type FunctionArgs,
  type FunctionReturnType,
} from "convex/server";
import type { BrokerageAdminApi as API } from "../../../shared/brokerageAdminApi";
import type { Id } from "../../../convex/_generated/dataModel";
import { api } from "../../../convex/_generated/api";
import { uploadBlobWithTimeout } from "../lib/upload";
import "./brokerage.css";
import { BrokerageCampaigns } from './BrokerageCampaigns';
import { BrokeragePool } from './BrokeragePool';
import { DEFAULT_SALE_APPEAL_TRUST, DEFAULT_SALE_INSPECTION_METHODS } from '../../../convex/lib/brokerageSaleInspection';
import { DEFAULT_SALE_BUYER_OPENING_LINES, DEFAULT_SALE_BUYER_RESPONSE_LINES,
  DEFAULT_SALE_SPECIAL_RESPONSE_LINES, DEFAULT_SALE_TOPIC_QUESTIONS } from '../../../convex/lib/brokerageSaleDialogue';

const stockListRef = makeFunctionReference<'query', { status: 'pending' | 'blocked' | 'listed' | 'scrapped'; limit?: number },
  Array<{ id: Id<'brokerageSystemStock'>; vehicleGameId: string; status: string; eligibleAt: number; updatedAt: number; listingGameId: string | null }>>('brokerageSaleStockAdmin:list');
const stockManageRef = makeFunctionReference<'mutation', { id: Id<'brokerageSystemStock'>; action: 'publish' | 'defer' | 'block' | 'unblock'; deferHours?: number },
  { status: string; eligibleAt: number }>('brokerageSaleStockAdmin:manage');
const recentStatsRef = makeFunctionReference<'query', {}, {
  sampleLimit: number;
  buy: { recent: number; completed: number; active: number; endedWithoutTrade: number };
  sell: { recent: number; completed: number; active: number; endedWithoutTrade: number };
}>('brokerageSaleAdminStats:recent');

const listRef = makeFunctionReference<
  "query",
  FunctionArgs<API["list"]>,
  FunctionReturnType<API["list"]>
>("brokerageAdmin:list");
const getRef = makeFunctionReference<
  "query",
  FunctionArgs<API["get"]>,
  FunctionReturnType<API["get"]>
>("brokerageAdmin:get");
const validateRef = makeFunctionReference<
  "query",
  FunctionArgs<API["validate"]>,
  FunctionReturnType<API["validate"]>
>("brokerageAdmin:validate");
const previewRef = makeFunctionReference<
  "query",
  FunctionArgs<API["preview"]>,
  FunctionReturnType<API["preview"]>
>("brokerageAdmin:preview");
const createRef = makeFunctionReference<
  "mutation",
  FunctionArgs<API["createDraft"]>,
  FunctionReturnType<API["createDraft"]>
>("brokerageAdmin:createDraft");
const cloneRef = makeFunctionReference<
  "mutation",
  FunctionArgs<API["cloneDraft"]>,
  FunctionReturnType<API["cloneDraft"]>
>("brokerageAdmin:cloneDraft");
const saveSettingsRef = makeFunctionReference<
  "mutation",
  FunctionArgs<API["saveSettings"]>,
  FunctionReturnType<API["saveSettings"]>
>("brokerageAdmin:saveSettings");
const saveContentRef = makeFunctionReference<
  "mutation",
  FunctionArgs<API["saveContent"]>,
  FunctionReturnType<API["saveContent"]>
>("brokerageAdmin:saveContent");
const publishRef = makeFunctionReference<
  "mutation",
  FunctionArgs<API["publish"]>,
  FunctionReturnType<API["publish"]>
>("brokerageAdmin:publish");
type VersionId = FunctionArgs<API["get"]>["id"];
type Detail = NonNullable<FunctionReturnType<API["get"]>>;
type Content = NonNullable<Detail["content"]>;
type Settings = NonNullable<Detail["settings"]>;
const statusName = {
  draft: "Taslak",
  published: "Yayınlandı",
  archived: "Arşiv",
};
const skillLabels = {
  bargaining: "Pazarlık",
  persuasion: "İkna",
  peopleReading: "İnsan Okuma",
  vehicleKnowledge: "Araç Bilgisi",
  marketKnowledge: "Piyasa Bilgisi",
  connections: "Çevre ve Bağlantılar",
};
const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "İşlem tamamlanamadı.";

export function Brokerage() {
  const [campaignsOpen,setCampaignsOpen]=useState(false);
  const [kind, setKind] = useState<"settings" | "content">("content");
  const [selected, setSelected] = useState<VersionId | null>(null);
  const [newKey, setNewKey] = useState("");
  const [template, setTemplate] = useState<Content["personality"]>("experienced");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const versions = useQuery(listRef, { kind, limit: 50 });
  const detail = useQuery(getRef, selected ? { id: selected } : "skip");
  const create = useMutation(createRef);
  async function add() {
    setBusy(true);
    setError("");
    try {
      const result = await create({
        kind,
        ...(kind === "content" ? { key: newKey.trim(), personality: template } : {}),
      });
      setSelected(result.id);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="brokerage">
      <section className="brokerage-intro">
        <div>
          <span className="eyebrow">İÇERİK ATÖLYESİ</span>
          <h2>Simsarlık yönetimi</h2>
          <p className="muted">
            Taslağı düzenle, doğrula ve ayrı bir işlemle yayınla. Yayınlanan
            sürüm değişmez; mevcut görüşmeler kendi sürümünü korur.
          </p>
        </div>
        <span className="count-pill">Simsarlık · İçerik yönetimi</span>
      </section>
      <div className="brokerage-note">
        Bu ekran içerik sürümlerini yönetir. Oyunculara açmadan önce yayımlanmış
        ayarlar, karakter içerikleri ve arama havuzu hazırlanmalıdır. Önizlemede
        para harcanmaz, oyuncu veya araç kaydı oluşturulmaz.
      </div>
      <BrokeragePool />
      <BrokerageRecentStats />
      <BrokerageSaleStock />
      <button className="btn" aria-expanded={campaignsOpen} onClick={()=>setCampaignsOpen(!campaignsOpen)}>{campaignsOpen?'Özel saatleri kapat':'Özel araç saatlerini yönet'}</button>
      {campaignsOpen&&<BrokerageCampaigns/>}
      <div className="brokerage-tabs" aria-label="İçerik türü">
        {(["content", "settings"] as const).map((value) => (
          <button
            className="btn"
            aria-pressed={kind === value}
            key={value}
            onClick={() => {
              if (
                selected &&
                !window.confirm(
                  "Açık formdaki kaydedilmemiş değişiklikler kaybolabilir. Devam edilsin mi?",
                )
              )
                return;
              setKind(value);
              setSelected(null);
            }}
          >
            {value === "content"
              ? "Karakter ve konuşma"
              : "Süre ve yetenek ayarları"}
          </button>
        ))}
      </div>
      {error && (
        <div className="error card" role="alert">
          {error}
        </div>
      )}
      <div className="brokerage-grid">
        <aside className="stack">
          <section className="card brokerage-form">
            <h3>Yeni taslak</h3>
            {kind === "content" && <label>Kişilik şablonu
              <select value={template} onChange={e=>setTemplate(e.target.value as Content["personality"])}>
                {PERSONALITIES.map(([id,label])=><option key={id} value={id}>{label}</option>)}
              </select>
              <small>Üç seçenekli başlangıç akışı oluşturulur; ayrıca doğrulama ve yayın gerekir.</small>
            </label>}
            {kind === "content" && (
              <label>
                İçerik anahtarı
                <input
                  placeholder="murat-sanayi"
                  value={newKey}
                  maxLength={64}
                  onChange={(e) => setNewKey(e.target.value)}
                />
                <small>Küçük harf, rakam ve tire kullan.</small>
              </label>
            )}
            <button
              className="btn primary"
              disabled={busy || (kind === "content" && !newKey.trim())}
              onClick={() => void add()}
            >
              {busy ? "Oluşturuluyor…" : "Taslak oluştur"}
            </button>
          </section>
          <div className="brokerage-list" aria-label="Sürümler">
            {versions === undefined ? (
              <p role="status">Sürümler yükleniyor…</p>
            ) : !versions.length ? (
              <p className="muted">Henüz sürüm yok. İlk taslağı oluştur.</p>
            ) : (
              versions.map((version) => (
                <button
                  key={version.id}
                  aria-pressed={selected === version.id}
                  onClick={() => {
                    if (
                      selected &&
                      selected !== version.id &&
                      !window.confirm(
                        "Kaydedilmemiş değişiklikler kaybolabilir. Sürüm değiştirilsin mi?",
                      )
                    )
                      return;
                    setSelected(version.id);
                  }}
                >
                  <strong>{version.title}</strong>
                  <small>
                    v{version.version} · {statusName[version.status]} · r
                    {version.revision}
                  </small>
                </button>
              ))
            )}
          </div>
          <small>En son 50 sürüm gösterilir.</small>
        </aside>
        <div>
          {!selected ? (
            <div className="card empty-state">
              Düzenlemek veya önizlemek için bir sürüm seç.
            </div>
          ) : detail === undefined ? (
            <div className="card" role="status">
              İçerik yükleniyor…
            </div>
          ) : !detail ? (
            <div className="card">Sürüm bulunamadı.</div>
          ) : (
            <VersionEditor
              key={selected}
              detail={detail}
              onSelect={setSelected}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function BrokerageRecentStats() {
  const stats = useQuery(recentStatsRef, {});
  return <section className="brokerage-note">
    <h3>Son Simsarlık görüşmeleri</h3>
    <p>Her yönde son {stats?.sampleLimit ?? 100} başlatılmış oturum. Başlatma öncesi engellenen istekler ve daha eski oturumlar sayılmaz.</p>
    {stats === undefined ? <p role="status">Görüşmeler yükleniyor…</p> :
      <div className="brokerage-fields">
        {([['Alım', stats.buy], ['Satım', stats.sell]] as const).map(([label, row]) =>
          <div key={label}><strong>{label}</strong>
            <p>{row.recent} deneme · {row.completed} tamamlandı · {row.active} sürüyor · {row.endedWithoutTrade} işlemsiz bitti</p>
          </div>)}
      </div>}
  </section>;
}

function BrokerageSaleStock() {
  const [status, setStatus] = useState<'pending' | 'blocked' | 'listed'>('pending');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const rows = useQuery(stockListRef, { status, limit: 30 });
  const manage = useMutation(stockManageRef);
  async function perform(id: Id<'brokerageSystemStock'>, action: 'publish' | 'defer' | 'block' | 'unblock') {
    setError('');
    setBusy(`${id}:${action}`);
    try { await manage({ id, action, ...(action === 'defer' ? { deferHours: 24 } : {}) }); }
    catch (cause) { setError(errorText(cause)); }
    finally { setBusy(null); }
  }
  return <section className="brokerage-note">
    <h3>NPC satışından gelen araçlar</h3>
    <p>Gecikme ve günlük ilan sınırı yayınlanan ayar sürümünden okunur. Manuel yayına alma da kondisyon denetiminden geçer.</p>
    <div className="brokerage-tabs" aria-label="Stok durumu">
      {(['pending', 'blocked', 'listed'] as const).map(value =>
        <button key={value} className="btn" aria-pressed={status === value} onClick={() => setStatus(value)}>
          {value === 'pending' ? 'Bekleyen' : value === 'blocked' ? 'Engelli' : 'İlanda'}
        </button>)}
    </div>
    {error && <p role="alert">{error}</p>}
    {rows?.length === 0 && <p>Bu durumda araç yok.</p>}
    {rows?.map(row => <div key={row.id} className="brokerage-stock-row">
      <strong>{row.vehicleGameId}</strong>
      <span>{row.status === 'listed' ? row.listingGameId : `Uygunluk: ${new Date(row.eligibleAt).toLocaleString('tr-TR')}`}</span>
      {row.status === 'pending' && <div>
        <button className="btn" disabled={busy !== null} onClick={() => void perform(row.id, 'publish')}>Yayına al</button>
        <button className="btn" disabled={busy !== null} onClick={() => void perform(row.id, 'defer')}>24 saat ertele</button>
        <button className="btn" disabled={busy !== null} onClick={() => void perform(row.id, 'block')}>Engelle</button>
      </div>}
      {row.status === 'blocked' && <button className="btn" disabled={busy !== null}
        onClick={() => void perform(row.id, 'unblock')}>Yeniden sıraya al</button>}
    </div>)}
  </section>;
}

function VersionEditor({
  detail,
  onSelect,
}: {
  detail: Detail;
  onSelect: (id: VersionId) => void;
}) {
  const [settings, setSettings] = useState(detail.settings);
  const [content, setContent] = useState(detail.content);
  const [revision, setRevision] = useState(detail.meta.revision);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const saveSettings = useMutation(saveSettingsRef);
  const saveContent = useMutation(saveContentRef);
  const clone = useMutation(cloneRef);
  const publish = useMutation(publishRef);
  const generateUploadUrl = useMutation(api.vehicleModels.adminGenerateUploadUrl);
  const verifyAdminImage = useAction(api.imageProcessing.verifyAdminImage);
  const validation = useQuery(
    validateRef,
    checking && !dirty ? { id: detail.meta.id } : "skip",
  );
  const stale = detail.meta.revision !== revision;
  const editable = detail.meta.status === "draft";
  const changed = () => {
    setDirty(true);
    setChecking(false);
    setConfirmed(false);
    setPreviewing(false);
    setMessage("");
  };
  async function uploadScene(file: File) {
    if (!content || detail.meta.kind !== "content") return;
    setUploading(true);
    setError("");
    try {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) {
        throw new Error('En fazla 10 MB boyutunda JPEG, PNG veya WebP görsel seçin.');
      }
      const targetKey = String(detail.meta.id);
      const { uploadUrl, token } = await generateUploadUrl({ purpose: 'brokerage_scene', targetKey });
      const storageId = await uploadBlobWithTimeout(uploadUrl, file, file.type);
      await verifyAdminImage({ token, storageId, purpose: 'brokerage_scene', targetKey });
      setContent(previous => previous ? { ...previous, sceneStorageId: storageId } : previous);
      changed();
      setMessage('Görsel doğrulandı. Taslağı kaydedin.');
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setUploading(false);
    }
  }
  async function perform(action: "save" | "clone" | "publish") {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (action === "clone") {
        const result = await clone({ id: detail.meta.id });
        onSelect(result.id);
        return;
      }
      if (action === "save") {
        const result = settings
          ? await saveSettings({
              id: detail.meta.id as Id<"brokerageSettingsVersions">,
              expectedRevision: revision,
              settings,
            })
          : await saveContent({
              id: detail.meta.id as Id<"brokerageContentVersions">,
              expectedRevision: revision,
              content: content!,
            });
        setRevision(result.revision);
        setDirty(false);
        setChecking(true);
        setMessage("Taslak kaydedildi. Henüz yayınlanmadı.");
      } else {
        const result = await publish({
          id: detail.meta.id,
          expectedRevision: revision,
        });
        setRevision(result.revision);
        setConfirmed(false);
        setMessage("Sürüm yayınlandı. Mevcut görüşmeler değiştirilmedi.");
      }
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="stack">
      <section className="card brokerage-form">
        <div className="section-title">
          <div>
            <h2>{detail.meta.title}</h2>
            <p>
              v{detail.meta.version} · {statusName[detail.meta.status]} ·
              Düzenleme {revision}
              {dirty ? " · Kaydedilmedi" : ""}
            </p>
          </div>
          <button
            className="btn"
            disabled={busy || editable}
            onClick={() => void perform("clone")}
          >
            Yeni taslağa kopyala
          </button>
        </div>
        {stale && (
          <div className="brokerage-note">
            Bu sürüm başka bir işlemle değişti. Kaydetmeden önce güncel halini
            yükle.{" "}
            <button
              className="btn"
              onClick={() => {
                if (
                  dirty &&
                  !window.confirm(
                    "Kaydedilmemiş değişiklikler silinecek. Güncel hali yüklensin mi?",
                  )
                )
                  return;
                setSettings(detail.settings);
                setContent(detail.content);
                setRevision(detail.meta.revision);
                setDirty(false);
                setChecking(false);
                setConfirmed(false);
                setPreviewing(false);
              }}
            >
              Güncel halini yükle
            </button>
          </div>
        )}
        {!editable && (
          <p className="muted">
            Bu sürüm kilitli. Değiştirmek için yeni taslağa kopyala.
          </p>
        )}
        <fieldset disabled={!editable || busy || uploading}>
          <legend>{settings ? "Oyun dengesi" : "Karakter ve senaryo"}</legend>
          {content && <label>Sahne görseli yükle
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => {
              const file = e.target.files?.[0];
              if (file) void uploadScene(file);
              e.target.value = '';
            }} />
            {uploading && <small>Görsel yükleniyor ve doğrulanıyor…</small>}
          </label>}
          {settings ? (
            <SettingsFields
              value={settings}
              onChange={(next) => {
                setSettings(next);
                changed();
              }}
            />
          ) : content ? (
            <ContentFields
              value={content}
              onChange={(next) => {
                setContent(next);
                changed();
              }}
            />
          ) : null}
        </fieldset>
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}
        {message && (
          <div className="ok" role="status">
            {message}
          </div>
        )}
        <div className="brokerage-actions">
          {editable && (
            <button
              className="btn primary"
              disabled={busy || uploading || stale || !dirty}
              onClick={() => void perform("save")}
            >
              Taslağı kaydet
            </button>
          )}
          <button
            className="btn"
            disabled={busy || uploading || dirty || stale}
            onClick={() => setChecking(true)}
          >
            Kaydı doğrula
          </button>
          <button
            className="btn"
            disabled={busy || uploading || dirty || stale}
            onClick={() => setPreviewing((value) => !value)}
          >
            Önizleme {previewing ? "kapat" : "aç"}
          </button>
        </div>
        {dirty && (
          <small>Doğrulama ve önizleme için önce değişiklikleri kaydet.</small>
        )}
        {checking &&
          !dirty &&
          (validation === undefined ? (
            <p role="status">Kontrol ediliyor…</p>
          ) : (
            <div role="status">
              {validation.valid ? (
                <p className="ok">Yayın kontrolleri başarılı.</p>
              ) : (
                <>
                  <p>Yayın öncesi düzeltilmesi gerekenler:</p>
                  <ul className="brokerage-errors">
                    {validation.errors.map((text, i) => (
                      <li key={i}>{text}</li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          ))}
        {editable && validation?.valid && !dirty && !stale && (
          <div className="brokerage-confirm">
            <p>
              Yayınlama bu sürümü kilitler. Yeni oyun akışları bağlandığında
              kullanılabilecek içerik sürümüne dönüştürür; mevcut oturumları
              değiştirmez.
            </p>
            <label>
              <span>
                <input
                  style={{ width: "auto" }}
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />{" "}
                Bu sürümü yayınlamayı onaylıyorum.
              </span>
            </label>
            <button
              className="btn primary"
              disabled={busy || uploading || !confirmed}
              onClick={() => void perform("publish")}
            >
              Sürümü yayınla
            </button>
          </div>
        )}
      </section>
      {previewing && !dirty && !stale && <ScenarioPreview detail={detail} />}
    </div>
  );
}

function SettingsFields({
  value,
  onChange,
}: {
  value: Settings;
  onChange: (v: Settings) => void;
}) {
  const fields: {
    key: "searchMinMs" | "searchMaxMs" | "cooldownMs" | "opportunityMs" | "conversationMs" | "maxTurns" | "connectionsReductionPerLevel";
    label: string;
    factor: number;
  }[] = [
    { key: "searchMinMs", label: "En kısa arama (saniye)", factor: 1000 },
    { key: "searchMaxMs", label: "En uzun arama (saniye)", factor: 1000 },
    {
      key: "cooldownMs",
      label: "Yeniden arama beklemesi (saniye)",
      factor: 1000,
    },
    { key: "opportunityMs", label: "Fırsat süresi (dakika)", factor: 60000 },
    { key: "conversationMs", label: "Görüşme süresi (dakika)", factor: 60000 },
    { key: "maxTurns", label: "En fazla konuşma turu", factor: 1 },
    {
      key: "connectionsReductionPerLevel",
      label: "Bağlantılar: seviye başına süre indirimi (%)",
      factor: 0.01,
    },
  ];
  return (
    <div className="brokerage-form">
      <div className="brokerage-fields">
        {fields.map((field) => (
          <label key={field.key}>
            {field.label}
            <input
              type="number"
              step="any"
              value={value[field.key] / field.factor}
              onChange={(e) =>
                onChange({
                  ...value,
                  [field.key]: Number(e.target.value) * field.factor,
                })
              }
            />
          </label>
        ))}
      </div>
      <h3>Günlük tamamlanan Simsarlık işlemleri</h3>
      <p className="brokerage-note">Hak yalnız araç ve para devri tamamlandığında kullanılır. Başarısız görüşme hak harcamaz. Gün Türkiye saatiyle yenilenir.</p>
      <div className="brokerage-fields">
        <label>Günlük araç alım limiti
          <input type="number" min="0" max="100" step="1" value={value.dailyBuyLimit ?? 3}
            onChange={(event) => onChange({ ...value, dailyBuyLimit: Number(event.target.value) })} />
        </label>
        <label>Günlük araç satım limiti
          <input type="number" min="0" max="100" step="1" value={value.dailySellLimit ?? 3}
            onChange={(event) => onChange({ ...value, dailySellLimit: Number(event.target.value) })} />
        </label>
        <label>NPC'ye araç satışı
          <select value={value.saleEnabled ? 'on' : 'off'}
            onChange={(event) => onChange({ ...value, saleEnabled: event.target.value === 'on' })}>
            <option value="off">Kapalı</option><option value="on">Açık</option>
          </select>
        </label>
      </div>
      <h3>Araç satış yolculuğu ve Sistem Pazarı</h3>
      <p className="brokerage-note">Bu süreler, taslak yayınlanıp etkin arama havuzunda seçildikten sonra yeni satış görüşmelerine uygulanır. Araç satıldıktan sonra uygun stok belirtilen saat aralığında Sistem Pazarı'na döner.</p>
      <div className="brokerage-fields">
        {([
          { key: 'saleTravelMinMs', label: 'En kısa alıcı yolculuğu (saniye)', factor: 1000, fallback: value.searchMinMs },
          { key: 'saleTravelMaxMs', label: 'En uzun alıcı yolculuğu (saniye)', factor: 1000, fallback: value.searchMaxMs },
          { key: 'saleStockMinHours', label: 'En erken pazara dönüş (saat)', factor: 1, fallback: 6 },
          { key: 'saleStockMaxHours', label: 'En geç pazara dönüş (saat)', factor: 1, fallback: 24 },
        ] as const).map(field => (
          <label key={field.key}>{field.label}
            <input type="number" min="1" step="1" value={(value[field.key] ?? field.fallback) / field.factor}
              onChange={event => onChange({ ...value, [field.key]: Number(event.target.value) * field.factor })} />
          </label>
        ))}
        <label>Sistem Pazarı'na otomatik dönüş
          <select value={value.saleStockEnabled === false ? 'off' : 'on'}
            onChange={event => onChange({ ...value, saleStockEnabled: event.target.value === 'on' })}>
            <option value="on">Açık</option><option value="off">Kapalı</option>
          </select>
        </label>
        <label>Günlük en fazla Sistem Pazarı ilanı
          <input type="number" min="0" max="100" step="1" value={value.saleStockDailyLimit ?? 20}
            onChange={event => onChange({ ...value, saleStockDailyLimit: Number(event.target.value) })} />
        </label>
        <label>Sistem Pazarı azami hasar sınıfı
          <select value={value.saleStockMaxDamageClass ?? 'medium'}
            onChange={event => onChange({ ...value,
              saleStockMaxDamageClass: event.target.value as 'none' | 'light' | 'medium' })}>
            <option value="none">Hasarsız</option><option value="light">Hafif hasar</option>
            <option value="medium">Orta hasar</option>
          </select>
        </label>
        <label>Sistem Pazarı ilan fiyatı (% piyasa değeri)
          <input type="number" min="80" max="150" step="1" value={value.saleStockListingPercent ?? 102}
            onChange={event => onChange({ ...value, saleStockListingPercent: Number(event.target.value) })} />
        </label>
      </div>
      <p className="brokerage-note">İlan fiyatı, NPC'nin araca ödediği bedelden en az %10 yüksek değilse araç stokta engelli kalır. Fiyatı veya koşulları düzelttikten sonra yeniden sıraya alınabilir.</p>
      <h3>NPC alıcıların fiyat bütçesi</h3>
      <p className="brokerage-note">Yüzde yükseldikçe ilk teklif ve olası tavan artar. Mevcut görüşmenin teklifi yeniden hesaplanmaz.</p>
      <div className="brokerage-fields">
        {([
          ['emre', 'Emre', 87], ['kemal', 'Kemal', 90], ['murat', 'Murat', 91],
          ['selim', 'Selim', 86], ['hasan', 'Hasan', 89], ['orhan', 'Orhan', 83],
        ] as const).map(([key, label, fallback]) => <label key={key}>{label} bütçesi (%)
          <input type="number" min="50" max="120" step="1"
            value={value.saleBuyerBudgetPercents?.[key] ?? fallback}
            onChange={event => onChange({ ...value,
              saleBuyerBudgetPercents: {
                emre: value.saleBuyerBudgetPercents?.emre ?? 87,
                kemal: value.saleBuyerBudgetPercents?.kemal ?? 90,
                murat: value.saleBuyerBudgetPercents?.murat ?? 91,
                selim: value.saleBuyerBudgetPercents?.selim ?? 86,
                hasan: value.saleBuyerBudgetPercents?.hasan ?? 89,
                orhan: value.saleBuyerBudgetPercents?.orhan ?? 83,
                [key]: Number(event.target.value),
              } })} />
        </label>)}
      </div>
      <h3>NPC seçilme ağırlığı</h3>
      <p className="brokerage-note">0 karakteri yeni satış görüşmelerinden çıkarır. Diğer değerler birbirine göre seçilme olasılığını belirler.</p>
      <div className="brokerage-fields">
        {([['emre', 'Emre'], ['kemal', 'Kemal'], ['murat', 'Murat'],
          ['selim', 'Selim'], ['hasan', 'Hasan'], ['orhan', 'Orhan']] as const).map(([key, label]) =>
          <label key={key}>{label} ağırlığı
            <input type="number" min="0" max="100" step="1" value={value.saleBuyerWeights?.[key] ?? 1}
              onChange={event => onChange({ ...value, saleBuyerWeights: {
                emre: value.saleBuyerWeights?.emre ?? 1, kemal: value.saleBuyerWeights?.kemal ?? 1,
                murat: value.saleBuyerWeights?.murat ?? 1, selim: value.saleBuyerWeights?.selim ?? 1,
                hasan: value.saleBuyerWeights?.hasan ?? 1, orhan: value.saleBuyerWeights?.orhan ?? 1,
                [key]: Number(event.target.value),
              } })} />
          </label>)}
      </div>
      <h3>NPC alıcı konuşması ve ekspertiz kararı</h3>
      <p className="brokerage-note">Açılış cümlesi ve ekspertiz ayarları yeni satış görüşmelerinde, seçilen ayar sürümüyle sabitlenir. Emre yüksek fiyat ve düşük güvende de hızlı görsel kontrol alışkanlığını korur; diğer alıcılar bu durumlarda kapsamlı kontrole geçer.</p>
      <div className="brokerage-fields">
        <label>Kapsamlı kontrole geçiş: piyasa üstü fiyat (%)
          <input type="number" min="100" max="200" step="1" value={value.saleInspectionPremiumPercent ?? 120}
            onChange={event => onChange({ ...value, saleInspectionPremiumPercent: Number(event.target.value) })} />
        </label>
        <label>Kapsamlı kontrole geçiş: güven puanı altı
          <input type="number" min="0" max="100" step="1" value={value.saleInspectionLowTrustThreshold ?? 25}
            onChange={event => onChange({ ...value, saleInspectionLowTrustThreshold: Number(event.target.value) })} />
        </label>
      </div>
      <div className="brokerage-fields">
        {([['emre', 'Emre'], ['kemal', 'Kemal'], ['murat', 'Murat'],
          ['selim', 'Selim'], ['hasan', 'Hasan'], ['orhan', 'Orhan']] as const).map(([key, label]) =>
          <div key={key} className="brokerage-npc-settings">
            <h4>{label}</h4>
            <label>İlk cümle
              <textarea rows={2} maxLength={200} value={value.saleBuyerOpeningLines?.[key] ?? DEFAULT_SALE_BUYER_OPENING_LINES[key]}
                onChange={event => onChange({ ...value, saleBuyerOpeningLines: {
                  ...DEFAULT_SALE_BUYER_OPENING_LINES, ...value.saleBuyerOpeningLines,
                  [key]: event.target.value,
                } })} />
            </label>
            <details>
              <summary>Konuşma tepkileri</summary>
              {([['clear', 'Açık yanıt'], ['vague', 'Eksik yanıt'],
                ['uncertain', 'Kanıtlanamayan yanıt'], ['repeated', 'Tekrar edilen söz'],
                ['angry', 'Israr sonrası öfke']] as const).map(([field, title]) =>
                <label key={field}>{title}
                  <textarea rows={2} maxLength={200}
                    value={value.saleBuyerResponseLines?.[key]?.[field]
                      ?? DEFAULT_SALE_BUYER_RESPONSE_LINES[key][field]}
                    onChange={event => onChange({ ...value, saleBuyerResponseLines: {
                      ...DEFAULT_SALE_BUYER_RESPONSE_LINES, ...value.saleBuyerResponseLines,
                      [key]: { ...DEFAULT_SALE_BUYER_RESPONSE_LINES[key],
                        ...value.saleBuyerResponseLines?.[key], [field]: event.target.value },
                    } })} />
                </label>)}
            </details>
            <label>Tercih ettiği kontrol
              <select value={value.saleInspectionMethods?.[key] ?? DEFAULT_SALE_INSPECTION_METHODS[key]}
                onChange={event => onChange({ ...value, saleInspectionMethods: {
                  ...DEFAULT_SALE_INSPECTION_METHODS, ...value.saleInspectionMethods,
                  [key]: event.target.value as 'visual' | 'records' | 'comprehensive',
                } })}>
                <option value="visual">Görsel</option><option value="records">Kayıt</option>
                <option value="comprehensive">Kapsamlı</option>
              </select>
            </label>
            <label>Ekspertizden vazgeçmeye ikna için en az güven
              <input type="number" min="0" max="100" step="1"
                value={value.saleInspectionAppealTrust?.[key] ?? DEFAULT_SALE_APPEAL_TRUST[key]}
                onChange={event => onChange({ ...value, saleInspectionAppealTrust: {
                  ...DEFAULT_SALE_APPEAL_TRUST, ...value.saleInspectionAppealTrust,
                  [key]: Number(event.target.value),
                } })} />
            </label>
          </div>)}
      </div>
      <details>
        <summary>Satış görüşmesi konu soruları</summary>
        <p className="brokerage-note">Her konu için iki farklı soru kullanılır. Açık görüşmeler başladıkları sürümün sorularını korur.</p>
        <div className="brokerage-fields">
          {([['opening', 'Açılış'], ['mileage', 'Kilometre'], ['body', 'Kaporta'],
            ['damage', 'Hasar'], ['mechanical', 'Mekanik'], ['evidence', 'Kanıt']] as const)
            .map(([topic, title]) => <div key={topic} className="brokerage-npc-settings">
              <h4>{title}</h4>
              {[0, 1].map(index => <label key={index}>Soru {index + 1}
                <textarea rows={2} maxLength={200}
                  value={(value.saleTopicQuestions?.[topic] ?? DEFAULT_SALE_TOPIC_QUESTIONS[topic])[index]}
                  onChange={event => onChange({ ...value, saleTopicQuestions: {
                    ...DEFAULT_SALE_TOPIC_QUESTIONS, ...value.saleTopicQuestions,
                    [topic]: (value.saleTopicQuestions?.[topic] ?? DEFAULT_SALE_TOPIC_QUESTIONS[topic])
                      .map((line, i) => i === index ? event.target.value : line),
                  } })} />
              </label>)}
            </div>)}
        </div>
      </details>
      <details>
        <summary>Özel alıcı yanıtları</summary>
        <p className="brokerage-note">Bu üç cümle tüm alıcılarda kullanılır.</p>
        <div className="brokerage-fields">
          {([['buyerLeaves', 'Görüşmeden ayrılma'], ['misleading', 'Kanıtla çelişki'],
            ['newEvidence', 'Yeni kayıt görülmesi']] as const).map(([key, title]) =>
            <label key={key}>{title}
              <textarea rows={2} maxLength={200}
                value={value.saleSpecialResponseLines?.[key] ?? DEFAULT_SALE_SPECIAL_RESPONSE_LINES[key]}
                onChange={event => onChange({ ...value, saleSpecialResponseLines: {
                  ...DEFAULT_SALE_SPECIAL_RESPONSE_LINES, ...value.saleSpecialResponseLines,
                  [key]: event.target.value,
                } })} />
            </label>)}
        </div>
      </details>
      <h3>Yetenek geliştirme maliyetleri · ₺</h3>
      <div className="brokerage-fields">
        {value.skillUpgradeCosts.map((cost, i) => (
          <label key={i}>
            Seviye {i + 1} → {i + 2}
            <input
              type="number"
              min="1"
              step="1"
              value={cost}
              onChange={(e) =>
                onChange({
                  ...value,
                  skillUpgradeCosts: value.skillUpgradeCosts.map((v, j) =>
                    j === i ? Number(e.target.value) : v,
                  ),
                })
              }
            />
          </label>
        ))}
      </div>
    </div>
  );
}

function ContentFields({
  value,
  onChange,
}: {
  value: Content;
  onChange: (v: Content) => void;
}) {
  const updateNode = (
    index: number,
    patch: Partial<Content["nodes"][number]>,
  ) =>
    onChange({
      ...value,
      nodes: value.nodes.map((node, i) =>
        i === index ? { ...node, ...patch } : node,
      ),
    });
  return (
    <div className="brokerage-form">
      <div className="brokerage-fields">
        <label>
          Satıcı adı
          <input
            value={value.npcName}
            onChange={(e) => onChange({ ...value, npcName: e.target.value })}
          />
        </label>
        <label>
          Mekân
          <input
            value={value.locationName}
            onChange={(e) =>
              onChange({ ...value, locationName: e.target.value })
            }
          />
        </label>
        <label>
          Kişilik
          <select
            aria-label="Kişilik"
            value={value.personality}
            onChange={(e) =>
              onChange({
                ...value,
                personality: e.target.value as Content["personality"],
              })
            }
          >
            {PERSONALITIES.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>Satıcı ve mekân görseli
          <select aria-label="Satıcı ve mekân görseli" value={value.visualKey ?? ''}
            onChange={e => onChange({ ...value, visualKey: (e.target.value || undefined) as Content['visualKey'] })}>
            <option value="">Eski kişilik eşleşmesini koru</option>
            <option value="murat">Murat · Sanayi</option>
            <option value="emre">Emre · Apartman</option>
            <option value="kemal">Kemal · Apartman</option>
            <option value="selim">Selim · Küçük galeri</option>
            <option value="hasan">Hasan · Çiftlik</option>
            <option value="orhan">Orhan · Oto pazarı</option>
          </select>
          <small>Kişilik değişse de seçtiğin kişi ve mekân sabit kalır. Yeni görüşmelere uygulanır.</small>
        </label>
        <label>Ekspertiz izni
          <select value={value.inspectionPolicy ?? 'allowed'} onChange={e=>onChange({...value,inspectionPolicy:e.target.value as Content['inspectionPolicy']})}>
            <option value="allowed">Kapsamlı ekspertize izin verir</option>
            <option value="soft_refusal">Önce reddeder; bir ikna hakkı vardır</option>
            <option value="denied">Kapsamlı ekspertizi reddeder</option>
          </select>
          <small>Ret hasar veya pert kanıtı değildir; reddedilen inceleme ücretlendirilmez.</small>
        </label>
        <label>
          Sahne görseli kayıt kimliği
          <input
            value={value.sceneStorageId ?? ""}
            readOnly
          />
          <small>
            Mevcut görselin depolama kimliği. Yayın için geçerli görsel gerekir.
          </small>
        </label>
        {(
          ["honestyMin", "honestyMax", "patienceMin", "patienceMax"] as const
        ).map((key, i) => (
          <label key={key}>
            {
              [
                "En düşük dürüstlük",
                "En yüksek dürüstlük",
                "En düşük sabır",
                "En yüksek sabır",
              ][i]
            }{" "}
            (0–100)
            <input
              type="number"
              min="0"
              max="100"
              value={value[key]}
              onChange={(e) =>
                onChange({ ...value, [key]: Number(e.target.value) })
              }
            />
          </label>
        ))}
        <label>
          Başlangıç düğümü
          <select
            value={value.entryNodeId}
            onChange={(e) =>
              onChange({ ...value, entryNodeId: e.target.value })
            }
          >
            {value.nodes.map((node) => (
              <option key={node.id} value={node.id}>
                {node.id}
              </option>
            ))}
          </select>
        </label>
      </div>
      <h3>Konuşma yolları</h3>
      <small>
        Her konuşmada üç cevap bulunur. Anlaşma ve ayrılma düğümleri yolu
        sonlandırır. Bu önizleme gerçek pazarlık motoru değildir.
      </small>
      {value.nodes.map((node, index) => (
        <fieldset className="brokerage-node" key={index}>
          <legend>
            {index + 1}. düğüm · {node.id}
          </legend>
          <div className="brokerage-fields">
            <label>
              Düğüm kimliği
              <input
                value={node.id}
                onChange={(e) => updateNode(index, { id: e.target.value })}
              />
            </label>
            <label>
              Tür
              <select
                value={node.kind}
                onChange={(e) =>
                  updateNode(index, {
                    kind: e.target.value as typeof node.kind,
                    choices:
                      e.target.value === "dialogue"
                        ? Array.from({ length: 3 }, (_, i) => ({
                            id: `cevap-${i + 1}`,
                            text: "",
                            nextNodeId: "",
                          }))
                        : [],
                    opensOffers: false,
                  })
                }
              >
                <option value="dialogue">Konuşma</option>
                <option value="agreement">Anlaşma</option>
                <option value="exit">Ayrılma</option>
              </select>
            </label>
          </div>
          <label>
            Satıcının cümlesi
            <textarea
              rows={3}
              value={node.speech}
              onChange={(e) => updateNode(index, { speech: e.target.value })}
            />
          </label>
          {node.kind === "dialogue" && (
            <label>
              <span>
                <input
                  type="checkbox"
                  style={{ width: "auto" }}
                  checked={node.opensOffers}
                  onChange={(e) =>
                    updateNode(index, { opensOffers: e.target.checked })
                  }
                />{" "}
                Bu noktada elle teklif alanını aç
              </span>
            </label>
          )}
          {node.choices.map((choice, ci) => (
            <div key={ci} className="brokerage-option">
              <label>
                {ci + 1}. cevap
                <input
                  value={choice.text}
                  onChange={(e) =>
                    updateNode(index, {
                      choices: node.choices.map((v, j) =>
                        j === ci ? { ...v, text: e.target.value } : v,
                      ),
                    })
                  }
                />
              </label>
              <label>
                Sonraki düğüm
                <select
                  value={choice.nextNodeId}
                  onChange={(e) =>
                    updateNode(index, {
                      choices: node.choices.map((v, j) =>
                        j === ci ? { ...v, nextNodeId: e.target.value } : v,
                      ),
                    })
                  }
                >
                  <option value="">Seç</option>
                  {value.nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.id}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Yetenek koşulu
                <select
                  value={choice.minimumSkill?.skill ?? ""}
                  onChange={(e) =>
                    updateNode(index, {
                      choices: node.choices.map((v, j) =>
                        j === ci
                          ? {
                              ...v,
                              minimumSkill: e.target.value
                                ? {
                                    skill: e.target
                                      .value as keyof typeof skillLabels,
                                    level: v.minimumSkill?.level ?? 1,
                                  }
                                : undefined,
                            }
                          : v,
                      ),
                    })
                  }
                >
                  <option value="">Koşulsuz</option>
                  {Object.entries(skillLabels).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              {choice.minimumSkill && (
                <label>
                  En az seviye
                  <input
                    type="number"
                    min="1"
                    max="10"
                    value={choice.minimumSkill.level}
                    onChange={(e) =>
                      updateNode(index, {
                        choices: node.choices.map((v, j) =>
                          j === ci
                            ? {
                                ...v,
                                minimumSkill: {
                                  ...choice.minimumSkill!,
                                  level: Number(e.target.value),
                                },
                              }
                            : v,
                        ),
                      })
                    }
                  />
                </label>
              )}
              <label>Konuşma yaklaşımı
                <select aria-label="Konuşma yaklaşımı" value={choice.approach ?? 'openness'} onChange={e=>updateNode(index,{choices:node.choices.map((item,j)=>j===ci?{...item,approach:e.target.value as typeof choice.approach}:item)})}>
                  <option value="direct">Kısa ve net</option><option value="respect">Saygı</option><option value="evidence">Somut gerekçe</option><option value="openness">Açıklık</option><option value="listen">Dinleme</option><option value="patient">Sabır</option>
                </select>
              </label>
              <label>Doğrulanmış bulgu koşulu
                <select aria-label="Doğrulanmış bulgu koşulu" value={choice.requiresFact ?? ''} onChange={e=>updateNode(index,{choices:node.choices.map((item,j)=>j===ci?{...item,requiresFact:(e.target.value || undefined) as typeof choice.requiresFact}:item)})}>
                  <option value="">Koşulsuz</option><option value="history_report">Kayıt raporu</option><option value="inspection_report">Kapsamlı ekspertiz</option>
                </select>
              </label>
            </div>
          ))}
          <button
            className="btn"
            type="button"
            onClick={() =>
              onChange({
                ...value,
                nodes: value.nodes.filter((_, i) => i !== index),
              })
            }
          >
            Bu düğümü kaldır
          </button>
        </fieldset>
      ))}
      <button
        className="btn"
        type="button"
        disabled={value.nodes.length >= 40}
        onClick={() =>
          onChange({
            ...value,
            nodes: [
              ...value.nodes,
              {
                id: `dugum-${Date.now()}`,
                speech: "",
                kind: "dialogue",
                opensOffers: false,
                choices: Array.from({ length: 3 }, (_, i) => ({
                  id: `cevap-${i + 1}`,
                  text: "",
                  nextNodeId: "",
                })),
              },
            ],
          })
        }
      >
        Konuşma düğümü ekle
      </button>
    </div>
  );
}

const PERSONALITIES = [
  ["hurried", "Aceleci"],
  ["attached", "Aracına bağlı"],
  ["experienced", "Tecrübeli"],
  ["skeptical", "Şüpheci"],
  ["talkative", "Konuşkan"],
  ["stubborn", "İnatçı"],
] as const;

function ScenarioPreview({ detail }: { detail: Detail }) {
  const settingsList = useQuery(listRef, { kind: "settings", limit: 50 });
  const contentList = useQuery(listRef, { kind: "content", limit: 50 });
  const [settingsId, setSettingsId] = useState(
    detail.settings
      ? (detail.meta.id as Id<"brokerageSettingsVersions">)
      : null,
  );
  const [contentId, setContentId] = useState(
    detail.content ? (detail.meta.id as Id<"brokerageContentVersions">) : null,
  );
  const [skills, setSkills] = useState({
    bargaining: 1,
    persuasion: 1,
    peopleReading: 1,
    vehicleKnowledge: 1,
    marketKnowledge: 1,
    connections: 1,
  });
  const [budget, setBudget] = useState(1_000_000);
  const [damageClass, setDamageClass] =
    useState<FunctionArgs<API["preview"]>["damageClass"]>("none");
  const [path, setPath] = useState<string[]>([]);
  const result = useQuery(
    previewRef,
    settingsId && contentId
      ? { settingsId, contentId, skills, budget, damageClass, path }
      : "skip",
  );
  return (
    <section className="card brokerage-form">
      <h2>Güvenli senaryo önizlemesi</h2>
      <p className="muted">
        Yalnızca kayıtlı içerik okunur. Bütçe ve hasar senaryo girdisidir;
        fiyat, ekspertiz ve satın alma motorları sonraki adımlarda bağlanacak.
      </p>
      <div className="brokerage-fields">
        <label>
          Ayar sürümü
          <select
            value={settingsId ?? ""}
            onChange={(e) => {
              setSettingsId(
                (e.target.value as Id<"brokerageSettingsVersions">) || null,
              );
              setPath([]);
            }}
          >
            <option value="">Seç</option>
            {settingsList?.map((v) => (
              <option key={v.id} value={v.id}>
                {v.title} · v{v.version} · {statusName[v.status]}
              </option>
            ))}
          </select>
        </label>
        <label>
          İçerik sürümü
          <select
            value={contentId ?? ""}
            onChange={(e) => {
              setContentId(
                (e.target.value as Id<"brokerageContentVersions">) || null,
              );
              setPath([]);
            }}
          >
            <option value="">Seç</option>
            {contentList?.map((v) => (
              <option key={v.id} value={v.id}>
                {v.title} · v{v.version} · {statusName[v.status]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Örnek bütçe · ₺
          <input
            type="number"
            min="0"
            max="1000000000000"
            value={budget}
            onChange={(e) => {
              setBudget(
                Math.max(0, Math.min(1e12, Math.floor(Number(e.target.value)))),
              );
              setPath([]);
            }}
          />
        </label>
        <label>
          Örnek hasar
          <select
            value={damageClass}
            onChange={(e) => {
              setDamageClass(e.target.value as typeof damageClass);
              setPath([]);
            }}
          >
            {[
              ["none", "Hasarsız"],
              ["light", "Hafif"],
              ["medium", "Orta"],
              ["heavy", "Ağır"],
              ["total_loss", "Pert"],
            ].map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {Object.entries(skillLabels).map(([key, label]) => (
          <label key={key}>
            {label}
            <input
              type="number"
              min="1"
              max="10"
              value={skills[key as keyof typeof skills]}
              onChange={(e) => {
                setSkills({
                  ...skills,
                  [key]: Math.max(
                    1,
                    Math.min(10, Math.floor(Number(e.target.value))),
                  ),
                });
                setPath([]);
              }}
            />
          </label>
        ))}
      </div>
      {!settingsId || !contentId ? (
        <p className="muted">
          Başlamak için bir ayar ve bir içerik sürümü seç.
        </p>
      ) : !result ? (
        <p role="status">Önizleme hazırlanıyor…</p>
      ) : (
        <div className="brokerage-preview">
          <span className="count-pill">SANDBOX · Gerçek işlem yok</span>
          {result.errors.length > 0 && (
            <ul className="brokerage-errors">
              {result.errors.map((text, i) => (
                <li key={i}>{text}</li>
              ))}
            </ul>
          )}
          {result.sceneUrl && (
            <img src={result.sceneUrl} alt="Seçili NPC sahnesi" />
          )}
          <small>
            Örnek normal arama:{" "}
            {result.searchDurationMs === null
              ? "—"
              : `${result.searchDurationMs / 1000} saniye`}
          </small>
          {result.currentNode && (
            <>
              <div className="brokerage-speech">
                {result.currentNode.speech}
              </div>
              {result.currentNode.opensOffers && (
                <small>
                  Bu düğümde teklif alanı açılır. Bu aşamada fiyat gönderimi
                  yapılmaz.
                </small>
              )}
              {result.currentNode.choices.map((choice) => (
                <button
                  className="btn"
                  key={choice.id}
                  disabled={Boolean(
                    choice.minimumSkill &&
                    skills[choice.minimumSkill.skill] <
                      choice.minimumSkill.level,
                  )}
                  onClick={() => setPath([...path, choice.id])}
                >
                  {choice.text}
                  {choice.minimumSkill
                    ? ` · ${skillLabels[choice.minimumSkill.skill]} ${choice.minimumSkill.level}`
                    : ""}
                </button>
              ))}
              {result.currentNode.kind !== "dialogue" && (
                <p>
                  {result.currentNode.kind === "agreement"
                    ? "Anlaşma yolu sonu — ödeme yapılmadı."
                    : "Görüşme yolu sonu."}
                </p>
              )}
            </>
          )}
          <button className="btn" onClick={() => setPath([])}>
            Baştan dene
          </button>
          <details>
            <summary>Konuşma geçmişi ({result.transcript.length})</summary>
            {result.transcript.map((line, i) => (
              <p key={i}>
                <strong>{line.speaker === "npc" ? "Satıcı" : "Sen"}:</strong>{" "}
                {line.text}
              </p>
            ))}
          </details>
        </div>
      )}
    </section>
  );
}
