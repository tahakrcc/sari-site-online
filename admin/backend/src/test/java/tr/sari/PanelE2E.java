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
}
