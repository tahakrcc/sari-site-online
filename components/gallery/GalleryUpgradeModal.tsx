import { AppModal as Modal } from '@/components/ui/AppModal';
import { ModalScrollArea } from '@/components/ui/ModalScrollArea';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { colors } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { errorMessage } from '@/lib/errors';
import type { GalleryUpgradeKind } from '@/shared/galleryUpgrades';

export function GalleryUpgradeModal({ kind, onClose }: { kind: GalleryUpgradeKind; onClose: () => void }) {
  const data = useQuery(api.galleryUpgrades.offers);
  const purchase = useMutation(api.galleryUpgrades.purchase);
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [done, setDone] = useState(false);
  const item = data?.items.find(item => item.kind === kind);
  const max = !!item && item.level >= item.maxLevel;
  const insufficient = !!item && !!data && data.balance < item.price;
  const disabled = busy || !item || max || item.locked || insufficient;
  const close = () => { if (!inFlight.current) onClose(); };
  const buy = async () => {
    if (inFlight.current || disabled || !item) return;
    inFlight.current = true; setBusy(true); setMessage('');
    try {
      const changed = await purchase({ kind, expectedLevel: item.level });
      setDone(true);
      setMessage(changed ? 'Kapasiten artırıldı. Galeri görünümün de güncellendi.' : 'Bu kademe zaten güncellenmiş. Güncel kapasiten gösteriliyor.');
    } catch (e) { setMessage(errorMessage(e)); }
    finally { inFlight.current = false; setBusy(false); }
  };
  return <Modal transparent animationType="fade" onRequestClose={close}>
    <ModalScrollArea style={styles.backdrop}>
      <View accessibilityViewIsModal style={styles.card}>
        <View style={styles.header}><Text style={styles.eyebrow}>GALERİ GELİŞTİRME</Text><Text style={styles.title}>{item?.title ?? 'Kapasite artırma'}</Text></View>
        <View style={styles.body}>
          {!item ? <Text style={styles.copy}>{data === undefined ? 'Bilgiler yükleniyor…' : 'Galeri bilgisi alınamadı.'}</Text> : <>
            <Text style={styles.copy}>{item.description}</Text>
            <View style={styles.capacity}>
              <View><Text style={styles.label}>MEVCUT</Text><Text style={styles.number}>{item.limit}</Text></View>
              {!done && !max ? <><Text style={styles.arrow}>→</Text><View><Text style={styles.label}>YENİ KAPASİTE</Text><Text style={styles.number}>{item.limit + item.slots}</Text></View><Text style={styles.badge}>+{item.slots} yer</Text></> : null}
            </View>
            {!done && !max ? <>
              <View style={styles.row}><Text style={styles.copy}>Yükseltme bedeli</Text><Text style={styles.price}>{formatPrice(item.price)}</Text></View>
              <View style={styles.row}><Text style={styles.copy}>Kullanılabilir bakiye</Text><Text style={styles.value}>{formatPrice(data!.balance)}</Text></View>
              {!insufficient ? <View style={styles.row}><Text style={styles.copy}>İşlem sonrası</Text><Text style={styles.value}>{formatPrice(data!.balance - item.price)}</Text></View> : null}
              <Text style={styles.note}>{item.locked ? `Galeri seviyesi ${item.requiredTier} gerekli. Oyuncu seviyesinden bağımsız olarak başarılı satışlarla gelişir.` : insufficient ? 'Bu geliştirme için kullanılabilir bakiyen yetersiz.' : 'Oyun parasıyla tek seferlik ödeme. Kazandığın kapasite kalıcıdır.'}</Text>
            </> : max && !done ? <Text style={styles.note}>Bu özellik en üst kademede.</Text> : null}
          </>}
          {message ? <Text accessibilityLiveRegion="polite" style={styles.note}>{message}</Text> : null}
          {!done && item && !max ? <Pressable accessibilityRole="button" disabled={disabled} style={[styles.confirm, disabled && styles.disabled]} onPress={() => void buy()}><Text style={styles.confirmText}>{busy ? 'Artırılıyor…' : item.locked ? `Galeri seviyesi ${item.requiredTier} gerekli` : insufficient ? 'Yetersiz bakiye' : 'Onayla ve artır'}</Text></Pressable> : null}
          <Pressable accessibilityRole="button" disabled={busy} onPress={close} style={styles.cancel}><Text style={styles.cancelText}>{done || max || item?.locked ? 'Tamam' : 'Vazgeç'}</Text></Pressable>
        </View>
      </View>
    </ModalScrollArea>
  </Modal>;
}
const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', padding: 20, backgroundColor: 'rgba(0,0,0,.55)' },
  card: { backgroundColor: colors.surface, borderRadius: 12, overflow: 'hidden' },
  header: { backgroundColor: '#111', padding: 20, borderBottomWidth: 3, borderBottomColor: colors.primary },
  eyebrow: { color: colors.primary, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  title: { color: '#fff', fontSize: 18, fontWeight: '800', marginTop: 6 },
  body: { padding: 20, gap: 14 }, copy: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  capacity: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#EDF5F8', padding: 16, borderRadius: 8 },
  label: { color: colors.muted, fontSize: 9, fontWeight: '700' }, number: { color: colors.brandBlue, fontSize: 28, fontWeight: '900', marginTop: 4 },
  arrow: { color: colors.brandBlue, fontSize: 22 }, badge: { color: colors.brandBlue, fontWeight: '800', fontSize: 12 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }, price: { color: colors.brandBlue, fontSize: 16, fontWeight: '800' }, value: { color: colors.ink, fontSize: 12, fontWeight: '700' },
  note: { color: colors.muted, fontSize: 12, lineHeight: 18 }, confirm: { backgroundColor: colors.brandBlue, minHeight: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 6 }, confirmText: { color: '#fff', fontSize: 13, fontWeight: '800' }, disabled: { opacity: .45 },
  cancel: { minHeight: 44, alignItems: 'center', justifyContent: 'center' }, cancelText: { color: colors.ink, fontSize: 13, fontWeight: '700' },
});
