# Galeri yükseltmeleri — yerel uygulama durumu

## Uygulandı
- Depo, aktif ilan ve konsinye kapasitesi ayrı hesaplanıyor.
- Galeriyi Geliştir ekranında her kapasite için 3 kalıcı kademe var.
- Kademe fiyatları taban fiyatın 1/2/4 katı; gereken galeri seviyesi 1/2/3.
- Depo: kademe başına +4, taban fiyat 250.000 oyun parası.
- İlan: kademe başına +5, taban fiyat 450.000 oyun parası.
- Konsinye: kademe başına +5, taban fiyat 300.000 oyun parası.
- Sunucu bakiye, seviye ve beklenen mevcut kademeyi doğruluyor; tekrarlanan onay yeniden ücret kesmiyor.
- Eski ek kapasite hakları korunuyor. Satın alınmış ek bina gizlense de +5 ilan hakkı sürüyor.
- Ortak bina çizimi depo, satış alanı ve konsinye genişlemelerini özel galeri ve şehir görünümüne taşıyor.
- Kapasite dolu ilan/satın alma ekranlarından ilgili yükseltmeye bağlantı var.
- Yeni nakit satışlarda alış bedeli, satış kesintisi, net tahsilat ve alış-satış farkı kaydediliyor. Maliyet bilgisi yalnızca satıcıya açılıyor.

## Doğrulama
- 153 test dosyası, 704 test geçti.
- Tip kontrolü, ölçek kontrolü ve diff boşluk kontrolü geçti.
- Simülatör açıldı ancak aktif hesap 7. seviyede ve galerisiz. Yükseltme ekranının satın alma ve 3D genişleme görsel kontrolü tamamlanmadı.

## Sınırlar / kalan işler
- Tamir, ekspertiz ve tanıtım giderlerini içeren tam maliyet muhasebesi henüz yok; ekrandaki sonuç bu nedenle net kâr olarak adlandırılmıyor.
- Eski işlemlere tahmini maliyet yazılmıyor.
- Vitrin kapasitesi 3 olarak korundu.
- Üretime dağıtım, TestFlight veya mağaza gönderimi yapılmadı.
