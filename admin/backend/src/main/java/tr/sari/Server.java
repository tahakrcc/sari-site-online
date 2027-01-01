package tr.sari;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.StreamReadFeature;
import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.json.JsonMapper;
import com.sun.net.httpserver.*;
import java.io.*;
import java.net.InetSocketAddress;
import java.util.*;
import java.util.concurrent.*;

public final class Server implements AutoCloseable {
    static final ObjectMapper JSON = JsonMapper.builder()
            .enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION)
            .disable(DeserializationFeature.ACCEPT_FLOAT_AS_INT)
            .disable(MapperFeature.ALLOW_COERCION_OF_SCALARS)
            .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
            .enable(DeserializationFeature.FAIL_ON_NULL_FOR_PRIMITIVES).build();
    private final CampaignStore store;
    private final HttpServer http;
    private final ExecutorService executor = Executors.newVirtualThreadPerTaskExecutor();
    private final String version;
    record Change(Long id, Integer revision) {}

    Server(int port, String db, String version) throws Exception {
        this.version = version;
        store = new CampaignStore(db,JSON);
        http = HttpServer.create(new InetSocketAddress("127.0.0.1",port), 0);
        http.createContext("/", this::handle);
        http.setExecutor(executor);
        http.start();
    }

    int port() { return http.getAddress().getPort(); }

    public static void main(String[] args) throws Exception {
        int port = Integer.parseInt(System.getProperty("port","8097"));
        String build = "local";
        try (var revision = Server.class.getResourceAsStream("/web/revision.txt")) {
            if (revision != null) build = new String(revision.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8).strip();
        }
        var app = new Server(port, System.getProperty("db","jdbc:h2:./data/campaigns"), build);
        Runtime.getRuntime().addShutdownHook(new Thread(app::close));
        System.out.println("Ödev paneli http://127.0.0.1:" + app.port());
    }

    private void handle(HttpExchange ex) throws IOException {
        try (ex) {
            ex.getResponseHeaders().set("Cache-Control","no-store");
            ex.getResponseHeaders().set("X-Content-Type-Options","nosniff");
            try {
                String path = ex.getRequestURI().getPath();
                if (path.startsWith("/api/")) api(ex,path);
                else serveWeb(ex,path);
            } catch (JsonProcessingException e) {
                reply(ex,400,Map.of("error","İstek biçimi geçersiz."));
            } catch (IllegalArgumentException e) {
                reply(ex,422,Map.of("error",e.getMessage()));
            } catch (IllegalStateException e) {
                reply(ex,409,Map.of("error",e.getMessage()));
            } catch (NoSuchElementException e) {
                reply(ex,404,Map.of("error","Kayıt bulunamadı."));
            } catch (Exception e) {
                e.printStackTrace();
                reply(ex,500,Map.of("error","Sunucu hatası."));
            }
        }
    }

    private void api(HttpExchange ex, String path) throws Exception {
        String method = ex.getRequestMethod();
        if ("GET".equals(method) && "/api/health".equals(path)) {
            reply(ex,200,Map.of("version",version,"status","ok","count",store.list().size()));
            return;
        }
        if ("GET".equals(method) && "/api/campaigns".equals(path)) {
            reply(ex,200,store.list());
            return;
        }
        if (!"POST".equals(method)) {
            reply(ex,405,Map.of("error","Geçersiz yöntem."));
            return;
        }
        String type = ex.getRequestHeaders().getFirst("Content-Type");
        if (type == null || !"application/json".equalsIgnoreCase(type.split(";",2)[0].trim())) {
            reply(ex,415,Map.of("error","JSON gerekli."));
            return;
        }
        byte[] body = ex.getRequestBody().readNBytes(16385);
        if (body.length > 16384) {
            reply(ex,413,Map.of("error","İstek çok büyük."));
            return;
        }
        switch (path) {
            case "/api/campaigns" -> reply(ex,200,store.save(JSON.readValue(body,Campaign.class)));
            case "/api/campaigns/check" -> {
                var conflicts = store.overlaps(JSON.readValue(body,Campaign.class));
                reply(ex,200,Map.of("valid",conflicts.isEmpty(),"overlaps",conflicts));
            }
            case "/api/campaigns/publish", "/api/campaigns/disable" -> {
                var change = JSON.readValue(body,Change.class);
                if (change == null || change.revision() == null)
                    throw new IllegalArgumentException("Sürüm gerekli.");
                reply(ex,200,store.change(change.id(),change.revision(),path.substring(path.lastIndexOf('/')+1)));
            }
            default -> reply(ex,404,Map.of("error","Bilinmeyen servis."));
        }
    }

    private void serveWeb(HttpExchange ex,String path) throws IOException {
        if (!path.startsWith("/assets/")) path = "/index.html";
        if (!path.matches("/index[.]html|/assets/[a-zA-Z0-9_.-]+")) throw new NoSuchElementException();
        try (var file = Server.class.getResourceAsStream("/web"+path)) {
            if (file == null) throw new NoSuchElementException();
            String type = path.endsWith(".js") ? "text/javascript" : path.endsWith(".css") ? "text/css"
                    : path.endsWith(".png") ? "image/png" : "text/html; charset=utf-8";
            send(ex,200,type,file.readAllBytes());
        }
    }

    private static void reply(HttpExchange ex,int code,Object payload) throws IOException {
        send(ex,code,"application/json; charset=utf-8",JSON.writeValueAsBytes(payload));
    }

    private static void send(HttpExchange ex,int code,String type,byte[] bytes) throws IOException {
        ex.getResponseHeaders().set("Content-Type",type);
        ex.sendResponseHeaders(code,bytes.length);
        ex.getResponseBody().write(bytes);
    }

    public void close() {
        http.stop(0);
        executor.shutdownNow();
        try { store.close(); } catch (Exception e) { e.printStackTrace(); }
    }
}
