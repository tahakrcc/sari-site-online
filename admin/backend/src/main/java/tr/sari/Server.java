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
    private final CommunityStore community;
    private final Sessions sessions;
    private final Market market;
    private final CampaignStore store;
    private final HttpServer http;
    private final ExecutorService executor = Executors.newVirtualThreadPerTaskExecutor();
    private final String version;
    record Change(Long id, Integer revision) {}

    Server(int port, String db, String version) throws Exception {
        this(port,db,version,false,null);
    }

    private Server(int port, String db, String version, boolean external, String secret) throws Exception {
        this.version = version;
        community = new CommunityStore(db);
        store = new CampaignStore(db);
        market = new Market(db);
        sessions = new Sessions(db,secret,external);
        http = HttpServer.create(new InetSocketAddress(external ? "0.0.0.0" : "127.0.0.1",port), 0);
        http.createContext("/", this::handle);
        http.setExecutor(executor);
        http.start();
    }

    int port() { return http.getAddress().getPort(); }

    public static void main(String[] args) throws Exception {
        int port = Integer.parseInt(System.getProperty("port",System.getenv().getOrDefault("PORT","8097")));
        String build = "local";
        try (var revision = Server.class.getResourceAsStream("/web/revision.txt")) {
            if (revision != null) build = new String(revision.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8).strip();
        }
        var app = new Server(port, System.getProperty("db","jdbc:h2:./data/final-panel"), build,
                Boolean.getBoolean("staging"), System.getenv("PANEL_PASSWORD"));
        Runtime.getRuntime().addShutdownHook(new Thread(app::close));
        System.out.println("Ödev paneli portu " + app.port());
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
        long now = System.currentTimeMillis();
        String token = sessions.token(ex.getRequestHeaders().getFirst("Cookie"));
        var user = sessions.access(token,now);
        if (user == null && !"/api/login".equals(path)) {
            reply(ex,401,Map.of("error","Oturum gerekli."));
            return;
        }
        if(user!=null && !user.allows(path,method)) {
            if(Access.required(path,method)==null) {
                reply(ex,"GET".equals(method)?405:404,Map.of("error","Bilinmeyen servis."));
            } else reply(ex,403,Map.of("error","Bu işlem için yetkiniz yok."));
            return;
        }
        if ("GET".equals(method) && "/api/market".equals(path)) {
            reply(ex,200,market.snapshot());
            return;
        }
        if ("GET".equals(method) && "/api/roles".equals(path)) {
            reply(ex,200,sessions.accounts());
            return;
        }
        if ("GET".equals(method) && "/api/audit".equals(path)) {
            reply(ex,200,sessions.history());
            return;
        }
        if ("GET".equals(method) && "/api/session".equals(path)) {
            reply(ex,200,user);
            return;
        }
        if ("GET".equals(method) && "/api/campaigns".equals(path)) {
            reply(ex,200,store.list());
            return;
        }
        if ("GET".equals(method) && "/api/players".equals(path)) {
            reply(ex,200,community.players());
            return;
        }
        if ("GET".equals(method) && "/api/support".equals(path)) {
            reply(ex,200,community.tickets());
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
        Object result;
        switch (path) {
            case "/api/roles" -> {
                reply(ex,200,sessions.assign(user,JSON.readValue(body,Sessions.Assignment.class)));
                return;
            }
            case "/api/listings" -> result = market.list(JSON.readValue(body,Market.Listing.class));
            case "/api/offers" -> result = market.bid(JSON.readValue(body,Market.Offer.class));
            case "/api/sales" -> result = market.sell(JSON.readValue(body,Market.Sale.class));
            case "/api/operations" -> {
                var note = Market.note(JSON.readValue(body,Market.Note.class));
                sessions.audit(user,note);
                reply(ex,200,Map.of("saved",note));
                return;
            }
            case "/api/players" -> result = community.edit(JSON.readValue(body,CommunityStore.Edit.class));
            case "/api/support" -> result = community.act(JSON.readValue(body,CommunityStore.Action.class));
            case "/api/login" -> {
                var id = sessions.login(JSON.readValue(body,Sessions.Login.class),now);
                if (id == null) {
                    reply(ex,401,Map.of("error","Geçersiz giriş."));
                    return;
                }
                sessions.logout(token);
                ex.getResponseHeaders().add("Set-Cookie",sessions.cookie(id));
                var account = sessions.access(id,now);
                sessions.audit(account,path);
                reply(ex,200,account);
                return;
            }
            case "/api/logout" -> {
                sessions.logout(token);
                ex.getResponseHeaders().add("Set-Cookie",sessions.cookie(null));
                reply(ex,200,Map.of("ok",true));
                return;
            }
            case "/api/campaigns" -> result = store.save(JSON.readValue(body,Campaign.class));
            case "/api/campaigns/check" -> {
                var conflicts = store.overlaps(JSON.readValue(body,Campaign.class));
                reply(ex,200,Map.of("valid",conflicts.isEmpty(),"overlaps",conflicts));
                return;
            }
            case "/api/campaigns/publish", "/api/campaigns/disable" -> {
                var change = JSON.readValue(body,Change.class);
                if (change == null || change.revision() == null)
                    throw new IllegalArgumentException("Sürüm gerekli.");
                result = store.change(change.id(),change.revision(),path.substring(path.lastIndexOf('/')+1));
            }
            default -> { reply(ex,404,Map.of("error","Bilinmeyen servis.")); return; }
        }
        sessions.audit(user,path);
        reply(ex,200,result);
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
        try { market.close(); } catch (Exception e) { e.printStackTrace(); }
        try { sessions.close(); } catch (Exception e) { e.printStackTrace(); }
        try { community.close(); } catch (Exception e) { e.printStackTrace(); }
        try { store.close(); } catch (Exception e) { e.printStackTrace(); }
    }
}
