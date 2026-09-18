import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();

describe('iOS scene lifecycle korumaları', () => {
  it('gelecek iOS üretimlerinde sahne desteğini açık tutar', () => {
    const config = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
    const plugin = config.expo.plugins.find(
      (entry: unknown) => Array.isArray(entry) && entry[0] === 'expo-build-properties'
    );

    expect(plugin?.[1]?.ios?.enableSceneSupport).toBe(true);
  });

  it('mevcut yerel iOS projesini Expo sahne delegesiyle başlatır', () => {
    const appDelegatePath = path.join(root, 'ios/SarAraba/AppDelegate.swift');
    const infoPlistPath = path.join(root, 'ios/SarAraba/Info.plist');

    // EAS temiz kaynak koddan derlerken ios klasörünü config plugin ile üretir.
    // Yerel native proje varsa, üretilmiş çıktının da doğru kaldığını koru.
    if (!fs.existsSync(appDelegatePath) || !fs.existsSync(infoPlistPath)) return;

    const appDelegate = fs.readFileSync(appDelegatePath, 'utf8');
    const infoPlist = fs.readFileSync(infoPlistPath, 'utf8');

    expect(appDelegate).toContain(
      'class AppDelegate: ExpoAppDelegate, ExpoReactNativeFactoryProvider {'
    );
    expect(appDelegate).not.toContain('window = UIWindow(frame: UIScreen.main.bounds)');
    expect(appDelegate).not.toContain('factory.startReactNative(');
    expect(infoPlist).toContain('<key>UIApplicationSceneManifest</key>');
    expect(infoPlist).toContain('<string>EXExpoAppSceneDelegate</string>');
  });
});
