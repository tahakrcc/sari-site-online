package tr.sari;

import java.nio.file.*;
import java.time.Duration;
import org.junit.jupiter.api.*;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.openqa.selenium.*;
import org.openqa.selenium.chrome.*;
import org.openqa.selenium.support.ui.*;
import static org.junit.jupiter.api.Assertions.*;

class PanelE2E {
    private ChromeDriver browser;
    private WebDriverWait wait;
    private String url;
    private String label="";

    @BeforeEach void open() {
        var options = new ChromeOptions();
        options.addArguments("--headless=new", "--window-size=1440,1080", "--disable-dev-shm-usage",
                "--no-first-run", "--disable-background-networking", "--disable-sync");
        options.setExperimentalOption("prefs",java.util.Map.of(
                "credentials_enable_service",false,
                "profile.password_manager_enabled",false,
                "profile.password_manager_leak_detection",false));
        browser = new ChromeDriver(options);
        wait = new WebDriverWait(browser,Duration.ofSeconds(12),Duration.ofMillis(150));
        url = "http://127.0.0.1:" + Integer.getInteger("panel.port",18097);
        browser.get(url);
    }

    @AfterEach void close(TestInfo info) throws Exception {
        if (browser == null) return;
        try {
            Files.write(Path.of("target",info.getTestMethod().orElseThrow().getName()+label+".png"),
                    browser.getScreenshotAs(OutputType.BYTES));
        } finally { browser.quit(); }
    }

    private WebElement ready(By by) {
        return wait.until(ExpectedConditions.elementToBeClickable(by));
    }

    private By button(String text) {
        return By.xpath("//button[normalize-space(.)='"+text+"']");
    }

    private void login() {
        loginAs("demo","demo");
        text(".dashboard-stack h2","Oyun kontrol altında.");
    }

    private void loginAs(String user,String password) {
        ready(By.id("username")).sendKeys(user);
        ready(By.id("password")).sendKeys(password);
        ready(button("Giriş Yap")).click();
    }

    private void campaigns() {
        ready(button("Özel araç saatlerini yönet")).click();
        ready(By.cssSelector("input[aria-label='Kampanya adı']"));
    }

    private void date(String field, String value) {
        var input = ready(By.cssSelector("input[aria-label='Kampanya "+field+"']"));
        browser.executeScript("""
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(arguments[0],arguments[1]);
            arguments[0].dispatchEvent(new Event('input',{bubbles:true}));
            """,input,value);
    }

    @Test void rejectsIncorrectPassword() {
        loginAs("demo","yanlis");
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.cssSelector(".error"),"Giriş başarısız"));
        assertTrue(browser.findElements(By.cssSelector("a[href='/brokerage']")).isEmpty());
    }

    @Test void campaignLifecycle() {
        login();
        ready(By.cssSelector("nav.side-nav a[href='/brokerage']")).click();
        campaigns();
        var name = By.cssSelector("input[aria-label='Kampanya adı']");
        ready(name).sendKeys("Selenium");
        date("başlangıcı","2030-01-12T18:00");
        date("bitişi","2030-01-12T17:00");
        ready(button("Taslağı kaydet")).click();
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.cssSelector("[role='alert']"),"Bitiş"));
        date("bitişi","2030-01-12T20:00");
        ready(button("Taslağı kaydet")).click();
        var publish = button("Doğrulanan taslağı yayınla");
        ready(publish);
        ready(name).sendKeys(" testi");
        assertFalse(browser.findElement(publish).isEnabled());
        ready(button("Taslağı kaydet")).click();
        ready(publish).click();
        wait.until(ExpectedConditions.alertIsPresent()).accept();
        ready(button("Selenium testi · Yayında"));
        assertFalse(browser.findElement(name).isEnabled());
        browser.navigate().refresh();
        campaigns();
        ready(button("Selenium testi · Yayında")).click();
        ready(button("Kampanyayı kapat")).click();
        wait.until(ExpectedConditions.alertIsPresent()).accept();
        ready(button("Selenium testi · Kapalı"));
        ready(By.cssSelector("button[aria-label='Çıkış yap']")).click();
        ready(button("Giriş Yap"));
    }

    private void visit(String path) {
        login();
        ready(By.cssSelector("nav.side-nav a[href='/"+path+"']")).click();
    }

    private void notice(String text) {
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.cssSelector(".community-ok"),text));
    }

    @Test void editsAndRestoresPlayer() {
        visit("players");
        var rows = By.cssSelector(".community tbody tr");
        wait.until(ExpectedConditions.numberOfElementsToBe(rows,2));
        var search = ready(By.cssSelector("[aria-label='Oyuncu ara']"));
        search.sendKeys("@demo0");
        var filtered = wait.until(ExpectedConditions.numberOfElementsToBe(rows,1));
        assertTrue(filtered.getFirst().getText().contains("@demo0"));
        ready(By.cssSelector(".community a[href='/players/demo-0']")).click();
        var level = ready(By.name("level"));
        level.clear();
        level.sendKeys("42");
        new Select(ready(By.name("state"))).selectByValue("suspended");
        ready(button("Değişiklikleri kaydet")).click();
        notice("Deniz kaydedildi");
        browser.navigate().refresh();
        assertEquals("42",ready(By.name("level")).getDomProperty("value"));
        var state = new Select(ready(By.name("state")));
        assertEquals("Askıda",state.getFirstSelectedOption().getText());
        state.selectByValue("active");
        ready(button("Değişiklikleri kaydet")).click();
        notice("Deniz kaydedildi");
        assertEquals("Aktif",new Select(ready(By.name("state"))).getFirstSelectedOption().getText());
    }

    @Test void repliesClosesAndReopensTicket() throws Exception {
        visit("support");
        ready(By.name("text")).sendKeys("Garajınızı yeniden açın.");
        ready(button("Yanıtla")).click();
        notice("Yanıt kaydedildi");
        ready(button("Talebi kapat")).click();
        notice("Talep kapatıldı");
        browser.navigate().refresh();
        assertEquals("Garajınızı yeniden açın.",ready(By.tagName("blockquote")).getText());
        assertTrue(browser.findElements(By.name("text")).isEmpty());
        Files.write(Path.of("target","ticket.png"),browser.getScreenshotAs(OutputType.BYTES));
        ready(button("Yeniden aç")).click();
        notice("Talep yeniden açıldı");
        assertTrue(ready(By.name("text")).isEnabled());
        ready(By.cssSelector("article a[href='/players/demo-0']")).click();
        ready(By.name("level"));
    }

    @Test void logoutProtectsDeepLinks() {
        visit("players");
        ready(By.cssSelector(".community tbody tr"));
        ready(By.cssSelector("button[aria-label='Çıkış yap']")).click();
        ready(button("Giriş Yap"));
        browser.get(url + "/support");
        ready(button("Giriş Yap"));
        assertTrue(browser.findElements(By.name("text")).isEmpty());
        assertNull(browser.manage().getCookieNamed("panelSession"));
    }

    @Test void blocksOverlappingCampaign() {
        visit("brokerage");
        campaigns();
        var name = By.cssSelector("[aria-label='Kampanya adı']");
        var publish = button("Doğrulanan taslağı yayınla");
        ready(name).sendKeys("İlk kampanya");
        date("başlangıcı","2032-02-01T17:00");
        date("bitişi","2032-02-01T20:00");
        ready(button("Taslağı kaydet")).click();
        ready(publish).click();
        wait.until(ExpectedConditions.alertIsPresent()).accept();
        ready(button("İlk kampanya · Yayında"));
        ready(button("Yeni taslak")).click();
        ready(name).sendKeys("İkinci kampanya");
        date("başlangıcı","2032-02-01T19:59");
        date("bitişi","2032-02-01T21:00");
        ready(button("Taslağı kaydet")).click();
        wait.until(ExpectedConditions.textToBePresentInElementLocated(
                By.cssSelector("section[aria-label='Özel araç kampanyaları'] [role='status']"),"Çakışan kampanyalar"));
        assertFalse(browser.findElement(publish).isEnabled());
    }

    @Test void rejectsInvalidPriorityAndDuplicateCars() {
        visit("brokerage");
        campaigns();
        ready(By.cssSelector("[aria-label='Kampanya adı']")).sendKeys("Sınır testi");
        date("başlangıcı","2031-01-12T18:00");
        date("bitişi","2031-01-12T19:00");
        var priority = ready(By.cssSelector("[aria-label='Kampanya önceliği']"));
        priority.clear();
        priority.sendKeys("1001");
        ready(button("Taslağı kaydet")).click();
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.cssSelector("[role='alert']"),"Öncelik"));
        priority.clear();
        priority.sendKeys("1000");
        ready(By.cssSelector("[aria-label='Kampanya aday havuzu']")).sendKeys("A,A");
        ready(button("Taslağı kaydet")).click();
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.cssSelector("[role='alert']"),"farklı araç"));
    }

    private void text(String selector,String expected) {
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.cssSelector(selector),expected));
    }

    @Test void dashboardOpensPlayerSearch() {
        login();
        ready(By.cssSelector(".dashboard-stack a[href='/players']")).click();
        ready(By.cssSelector("[aria-label='Oyuncu ara']")).sendKeys("demo1");
        text(".community tbody","Ege");
    }

    @ParameterizedTest(name="{0} · simülasyonu hesapla ve kaydet")
    @CsvSource({
        "tk-chests,20,Standart ödül oranı %80",
        "tk-collectibles,15,Seri 0001 – 0015",
        "battle-pass,4,Toplam 2000 deneyim puanı",
        "release-features,35,1.000 hesaptan 350 tanesi",
        "listings/generate,7,İki model için 14 ilan",
        "listings/emergency,20,80000 ₺",
        "auctions,1200,101200 ₺",
        "mobile-release,70,Güncelleme gerekli",
        "announcements,Sezon açılıyor,Sezon açılıyor",
        "broadcast,Garaj ödülü,Garaj ödülü"
    })
    void planning(String path,String value,String result) {
        label="-"+path.replace('/','-');
        visit(path);
        var field=ready(By.name("scenario"));
        assertFalse(browser.findElement(button("Planı kaydet")).isEnabled());
        field.sendKeys(value);
        text("output",result);
        ready(button("Planı kaydet")).click();
        text(".page p[role='status']","Denetim günlüğüne kaydedildi.");
    }

    @Test void invalidRolloutCannotBeSaved() {
        visit("release-features");
        ready(By.name("scenario")).sendKeys("101");
        text("output","aralığında");
        assertFalse(browser.findElement(button("Planı kaydet")).isEnabled());
    }

    @Test void catalogFilter() {
        visit("models/new");
        ready(By.cssSelector("[aria-label='Kayıt ara']")).sendKeys("Eksen");
        text(".page tbody","Kuzey");
        assertFalse(browser.findElement(By.cssSelector(".page tbody")).getText().contains("Anka"));
    }

    @Test void listingOfferSaleAndHistory() {
        visit("listings/new");
        new Select(ready(By.name("vehicle"))).selectByValue("C");
        ready(By.name("amount")).sendKeys("75000");
        ready(button("İlanı kaydet")).click();
        text(".page [role='status']","İşlem kaydedildi");
        ready(By.cssSelector("nav.side-nav a[href='/system-buyer']")).click();
        new Select(ready(By.name("listing"))).selectByVisibleText("#2 · C");
        new Select(ready(By.name("buyer"))).selectByValue("demo-1");
        ready(By.name("amount")).sendKeys("73000");
        ready(button("Teklif ver")).click();
        text(".page [role='status']","İşlem kaydedildi");
        ready(By.cssSelector("nav.side-nav a[href='/system-seller']")).click();
        ready(By.xpath("//tr[td[1]='2']//button")).click();
        wait.until(ExpectedConditions.alertIsPresent()).accept();
        text(".page [role='status']","İşlem kaydedildi");
        ready(By.cssSelector("nav.side-nav a[href='/transactions']")).click();
        text(".page tbody","73.000");
        browser.navigate().refresh();
        text(".page tbody","demo-1");
    }

    @Test void listingValidatesPrice() {
        visit("listings/new");
        ready(By.name("amount")).sendKeys("0");
        ready(button("İlanı kaydet")).click();
        assertFalse(browser.findElements(By.cssSelector("input:invalid")).isEmpty());
    }

    @Test void buyerCannotBidOnOwnCar() {
        visit("system-buyer");
        new Select(ready(By.name("listing"))).selectByValue("1");
        new Select(ready(By.name("buyer"))).selectByValue("demo-0");
        ready(By.name("amount")).sendKeys("10000");
        ready(button("Teklif ver")).click();
        text(".page [role='alert']","uygun değil");
    }

    @Test void sellerCanCancelApproval() {
        visit("system-seller");
        ready(button("Teklifi kabul et")).click();
        wait.until(ExpectedConditions.alertIsPresent()).dismiss();
        text(".page tbody","140.000");
    }

    @Test void salesSearch() {
        visit("transactions");
        ready(By.cssSelector("[aria-label='Kayıt ara']")).sendKeys("absent");
        assertTrue(browser.findElements(By.cssSelector(".page tbody tr")).isEmpty());
        ready(button("Pazarı yenile")).click();
        text(".page h2","Satış geçmişi");
    }

    @Test void healthCheck() {
        visit("health");
        ready(button("Servisi kontrol et")).click();
        text(".page p[role='status']","ok ·");
    }

    @Test void loginAudited() {
        visit("audit");
        ready(By.cssSelector("[aria-label='Günlük ara']")).sendKeys("/api/login");
        text(".page tbody","demo");
        assertTrue(browser.findElement(By.cssSelector(".page tbody tr")).getText().contains("/api/login"));
    }

    @Test void filterFeedbackByVersion() {
        visit("feedback");
        ready(By.cssSelector("[aria-label='Sürüm']")).sendKeys("0.0.0");
        text(".page","Geri bildirim bulunamadı");
    }

    @Test void archivedReports() {
        visit("moderation");
        new Select(ready(By.cssSelector("[aria-label='Şikâyet durumu']"))).selectByValue("reviewed");
        text(".page","Bu görünümde şikâyet yok");
    }

    @Test void storeRefunds() {
        visit("store-purchases");
        new Select(ready(By.cssSelector("[aria-label='Platform filtresi']"))).selectByValue("ios");
        var state = new Select(ready(By.cssSelector("[aria-label='Durum filtresi']")));
        state.selectByValue("refunded");
        assertEquals("İade",state.getFirstSelectedOption().getText());
        ready(By.cssSelector(".page .empty-state"));
    }

    @Test void supportCannotReachMarket() {
        loginAs("destek","destek");
        ready(By.cssSelector("nav.side-nav a[href='/support']"));
        assertTrue(browser.findElements(By.cssSelector("nav.side-nav a[href='/brokerage']")).isEmpty());
        browser.get(url+"/transactions");
        text(".page h2","Erişim reddedildi");
    }

    private void followProfileLink(String selector,String path) {
        var address=ready(By.cssSelector(selector)).getDomProperty("href");
        assertEquals(url+path,address);
        browser.get(address);
        wait.until(ExpectedConditions.urlToBe(address));
    }

    private void openPlayerAs(String account,String role) {
        loginAs(account,account);
        text(".side-user",role);
        text(".page h2",role);
        followProfileLink(".page a[href='/players']","/players");
        text(".community tbody","Deniz");
        followProfileLink(".community a[href='/players/demo-0']","/players/demo-0");
        text(".side-user",role);
        text(".community tr[aria-selected='true']","Deniz");
    }

    @Test void readOnlySupportProfile() {
        openPlayerAs("destek","Destek Personeli");
        text(".community p[role='status']","Salt okunur hesap");
        assertTrue(browser.findElements(By.name("level")).isEmpty());
    }

    @Test void moderatorProfileIsEditable() {
        openPlayerAs("mod","Moderatör");
        ready(By.name("level"));
        assertTrue(browser.findElements(By.cssSelector("nav.side-nav a[href='/audit']")).isEmpty());
    }

    @Test void searchAndNavigate() {
        login();
        ready(By.cssSelector(".search-trigger")).click();
        ready(By.cssSelector(".command-panel input")).sendKeys("Simsarlık");
        ready(By.cssSelector(".command-results button")).click();
        campaigns();
    }

    @Test void unknownProfile() {
        visit("players");
        ready(By.cssSelector(".community tbody tr"));
        browser.get(url+"/players/missing");
        text(".community","Oyuncu bulunamadı");
    }

    @Test void filterTicketsByPlayer() {
        visit("support");
        ready(By.cssSelector("[aria-label='Talep ara']")).sendKeys("Ege");
        text(".ticket-grid article","İlan süresi");
    }
}
