import React, { useRef, useState } from 'react';
import { Modal, StyleSheet, View, Text, Pressable, Image, ScrollView, Platform } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { AssetCanvas } from '../3d/AssetCanvas';
import { AppIcon } from '../ui/AppIcon';
import { colors, radius, spacing } from '@/constants/theme';
import { VehicleCategory, VehicleColor } from '@/types/vehicle';

type Props = {
  visible: boolean;
  onClose: () => void;
  onPhotosTaken: (uris: string[]) => void;
  color: string;
  category: string;
  initialPhotos?: string[];
  maxPhotos?: number;
  galleryName?: string;
  plateText?: string;
  galleryTier?: 1 | 2 | 3;
  section?: 'vehicle' | 'rental';
  brand?: string;
};

export function PhotoStudioModal({ visible, onClose, onPhotosTaken, color, category, initialPhotos = [], maxPhotos = 4, galleryName, plateText, galleryTier, section = 'vehicle', brand }: Props) {
  const [photos, setPhotos] = useState<string[]>(initialPhotos);
  const [viewMode, setViewMode] = useState<'exterior' | 'interior'>('exterior');
  const canvasRef = useRef<View>(null);

  const takePhoto = async () => {
    if (photos.length >= maxPhotos) return;
    if (!canvasRef.current) return;

    try {
      const uri = await captureRef(canvasRef, {
        format: 'jpg',
        quality: 0.8,
        result: Platform.OS === 'web' ? 'data-uri' : 'tmpfile',
      });
      setPhotos([...photos, uri]);
    } catch (e) {
      console.error('Failed to take photo', e);
    }
  };

  const removePhoto = (index: number) => {
    setPhotos(photos.filter((_, i) => i !== index));
  };

  const handleDone = () => {
    onPhotosTaken(photos);
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={handleDone}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Pressable onPress={handleDone} style={styles.headerBtn}>
            <AppIcon name="left" size={24} color={colors.ink} />
          </Pressable>
          <Text style={styles.title}>Fotoğraf Stüdyosu</Text>
          <Pressable onPress={handleDone} style={styles.headerBtnText}>
            <Text style={styles.doneText}>Bitti</Text>
          </Pressable>
        </View>

        <View style={styles.studioArea}>

          <View style={styles.canvasWrapper} ref={canvasRef} collapsable={false}>
            <AssetCanvas 
              section={section}
              brand={brand}
              color={color} 
              category={category} 
              autoRotate={false} 
              galleryName={galleryName} 
              plateText={plateText} 
              galleryTier={galleryTier}
              viewMode={viewMode}
              preserveDrawingBuffer
            />
          </View>
          
          <Text style={styles.instruction}>
            Aracı parmağınızla döndürüp istediğiniz açıyı ayarlayın, ardından çekim tuşuna basın.
          </Text>

          {/* Shutter Button */}
          <Pressable 
            onPress={takePhoto} 
            disabled={photos.length >= maxPhotos}
            style={[styles.shutterBtn, photos.length >= maxPhotos && styles.shutterBtnDisabled]}
          >
            <View style={styles.shutterInner} />
          </Pressable>
          <Text style={styles.counter}>{photos.length} / {maxPhotos} Çekildi</Text>
        </View>

        <View style={styles.galleryArea}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.galleryScroll}>
            {photos.map((uri, index) => (
              <View key={index} style={styles.thumbnailWrap}>
                <Image source={{ uri }} style={styles.thumbnail} />
                <Pressable onPress={() => removePhoto(index)} style={styles.removeBtn}>
                  <AppIcon name="close" size={14} color="#fff" />
                </Pressable>
              </View>
            ))}
            {photos.length === 0 && (
              <View style={styles.emptyGallery}>
                <Text style={styles.emptyGalleryText}>Henüz fotoğraf çekilmedi</Text>
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#111',
  },
  header: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: '#222',
  },
  headerBtn: {
    width: 44,
    height: 44,
    justifyContent: 'center',
  },
  headerBtnText: {
    height: 44,
    justifyContent: 'center',
  },
  title: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '700',
  },
  doneText: {
    color: colors.brandBlue,
    fontSize: 14,
    fontWeight: '700',
  },
  studioArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  canvasWrapper: {
    width: '100%',
    aspectRatio: 1.33,
    backgroundColor: '#E9EBEE',
  },
  instruction: {
    color: '#888',
    fontSize: 11,
    textAlign: 'center',
    marginTop: spacing.xl,
    paddingHorizontal: spacing.xl,
  },
  shutterBtn: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xxl,
  },
  shutterBtnDisabled: {
    opacity: 0.5,
  },
  shutterInner: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 2,
    borderColor: '#111',
  },
  counter: {
    color: '#888',
    fontSize: 11,
    marginTop: spacing.sm,
  },
  galleryArea: {
    height: 120,
    borderTopWidth: 1,
    borderTopColor: '#222',
    justifyContent: 'center',
  },
  galleryScroll: {
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    gap: spacing.md,
  },
  thumbnailWrap: {
    position: 'relative',
    width: 80,
    height: 60,
    borderRadius: radius.sm,
  },
  thumbnail: {
    width: '100%',
    height: '100%',
    borderRadius: radius.sm,
  },
  removeBtn: {
    position: 'absolute',
    top: -5,
    right: -5,
    backgroundColor: colors.danger,
    borderRadius: 12,
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#111',
  },
  viewModeToggle: {
    flexDirection: 'row',
    alignSelf: 'center',
    backgroundColor: '#EEF5F8',
    borderRadius: 8,
    padding: 4,
    marginBottom: 10,
  },
  viewModeBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 6,
  },
  viewModeBtnActive: {
    backgroundColor: colors.brandBlue,
  },
  viewModeText: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
  },
  viewModeTextActive: {
    color: colors.surface,
  },
  emptyGallery: {
    flex: 1,
    width: 300,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyGalleryText: {
    color: '#444',
    fontSize: 12,
  },
});
