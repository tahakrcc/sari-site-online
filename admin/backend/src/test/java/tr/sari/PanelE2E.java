package tr.sari;

import java.nio.file.*;
import java.time.Duration;
import org.junit.jupiter.api.*;
import org.openqa.selenium.*;
import org.openqa.selenium.chrome.*;
import org.openqa.selenium.support.ui.*;
import static org.junit.jupiter.api.Assertions.*;

class PanelE2E {
    private ChromeDriver browser;
    private WebDriverWait wait;
    private String url;

    @BeforeEach void open() {
        var options = new ChromeOptions();
        options.addArguments("--headless=new", "--window-size=1440,1080", "--disable-dev-shm-usage",
                "--no-first-run", "--disable-background-networking", "--disable-sync");
        browser = new ChromeDriver(options);
        wait = new WebDriverWait(browser,Duration.ofSeconds(12));
        url = "http://127.0.0.1:" + Integer.getInteger("panel.port",18097);
        browser.get(url);
    }

    @AfterEach void close(TestInfo info) throws Exception {
        if (browser == null) return;
        try {
            Files.write(Path.of("target",info.getTestMethod().orElseThrow().getName()+".png"),
                    browser.getScreenshotAs(OutputType.BYTES));
        } finally { browser.quit(); }
    }

    private WebElement ready(By by) {
        return wait.until(ExpectedConditions.elementToBeClickable(by));
    }

    private By button(String text) {
        return By.xpath("//button[normalize-space(.)='"+text+"']");
    }

    private void login(String password) {
        ready(By.id("username")).sendKeys("demo");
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
        login("yanlis");
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.cssSelector(".error"),"Giriş başarısız"));
        assertTrue(browser.findElements(By.cssSelector("a[href='/brokerage']")).isEmpty());
    }

    @Test void campaignLifecycle() {
        login("demo");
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
        login("demo");
        ready(By.cssSelector("nav.side-nav a[href='/"+path+"']")).click();
    }

    private void notice(String text) {
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.cssSelector(".community-ok"),text));
    }

    @Test void editsAndRestoresPlayer() {
        visit("players");
        var search = ready(By.cssSelector("[aria-label='Oyuncu ara']"));
        search.sendKeys("@demo0");
        assertEquals(1,browser.findElements(By.cssSelector(".community tbody tr")).size());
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
}
