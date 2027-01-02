# Sarı Araba · H2 veri modeli

[Şema](backend/src/main/resources/schema.sql) 20 uygulama tablosunu ve 20 yabancı anahtarı tanımlar. [Başlangıç kayıtları](backend/src/main/resources/seed.sql) boş bir ödev veritabanında oluşturulur.

## Kimlik ve erişim

```mermaid
erDiagram
    users ||--o{ sessions : username
    users ||--o{ audit_logs : username
    users ||--o{ user_roles : username
    roles ||--o{ user_roles : role_id
    roles ||--o{ role_permissions : role_id
    permissions ||--o{ role_permissions : permission_id
```

Her yönetici birden fazla oturum açabilir. Kullanıcı ile rol, rol ile izin arasındaki çoktan çoğa ilişkiler ara tablolarla tutulur. Ödevde her hesaba bir rol atanır. Rol değişince o hesaba ait oturumlar silinir. İşlemi yapan yönetici ve değişiklik aynı veritabanı işleminde günlüğe yazılır.

## Oyuncu ve destek

```mermaid
erDiagram
    cities ||--o{ players : city_id
    players ||--o{ tickets : player_id
    ticket_categories ||--o{ tickets : category_id
    tickets ||--o{ replies : ticket_id
```

Bir oyuncu birden fazla talep açabilir. Talep tek bir kategoriye aittir. Bir talep sıfır veya daha fazla yanıt içerebilir. Kapalı talebe yeni yanıt eklenmez. Oyuncu ve bilet değişikliklerinde eski sürümle yazma isteği 409 döner.

## Araç, kampanya ve satış

```mermaid
erDiagram
    vehicle_brands ||--o{ vehicle_models : brand_id
    vehicle_models |o--o{ vehicles : model_id
    players |o--o{ vehicles : owner_id
    vehicles ||--o{ listings : vehicle_id
    players ||--o{ listings : seller
    listings ||--o{ offers : listing_id
    players ||--o{ offers : buyer
    offers ||--o| transactions : offer_id
    campaigns ||--o{ campaign_vehicles : campaign_id
    vehicles ||--o{ campaign_vehicles : vehicle_id
```

Bir teklif en fazla bir satışla sonuçlanır. Satışta ilan kapatılır, iki bakiye güncellenir, araç devredilir ve işlem kaydedilir. Bir adım hata verirse tamamı geri alınır. Kampanyalarda aday araçların sırası korunur. Aday listesi boşsa tüm araçlar kapsanır. Katalogda henüz bulunmayan kampanya kodları için araç kimliği ayrılabilir. Model ve sahip atanana kadar bu kayıtlar satışa çıkamaz.

## Derste kontrol

1. A aracının sahibi Deniz, alıcı Ege. İlk teklif 140.000 ₺.
2. Satış Onayı ekranından teklifi kabul et. Araç İşlemleri ekranında satış kaydını aç.
3. Oyuncular listesinde Deniz'in bakiyesi 740.000 ₺, Ege'nin bakiyesi 160.000 ₺ olmalı. Katalogda A aracının sahibi artık Ege.
4. [ApiIT](backend/src/test/java/tr/sari/ApiIT.java) içinde `insufficientBalanceRollsBackListing`, `suspendedSellerRollsBackDebit` ve `doubleSaleCannotMoveMoneyTwice` metotlarıyla hatalı işlemlerin etkisini göster.
