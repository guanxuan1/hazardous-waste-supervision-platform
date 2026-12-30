package cn.waste.regulation.infrastructure.persistence;

import cn.waste.regulation.domain.model.Actor;
import cn.waste.regulation.domain.model.LoginAccount;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

import java.sql.*;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.function.Predicate;

import static cn.waste.regulation.domain.Values.*;
import static cn.waste.regulation.domain.model.LoginAccount.*;

/** Every mutation is protected by SqliteRegistry's BEGIN IMMEDIATE transaction. */
final class SqliteRegistrations {
    private static final TypeReference<Map<String,Object>> ROW = new TypeReference<>() {};
    private final Connection db;
    private final ObjectMapper json;
    private final SqliteAccounts accounts;

    private final boolean dongguanDemo;

    SqliteRegistrations(Connection db, ObjectMapper json, List<Map<String,Object>> demoReviewers) {
        this.dongguanDemo = !demoReviewers.isEmpty();
        this.db = db;
        this.json = json;
        accounts = new SqliteAccounts(db, json, demoReviewers);
    }

    void initialize() throws SQLException {
        try (var s = db.createStatement()) {
            s.execute("""
                    CREATE TABLE IF NOT EXISTS auth_registrations (
                        id TEXT PRIMARY KEY, kind TEXT NOT NULL, status TEXT NOT NULL,
                        login_key TEXT NOT NULL, company_key TEXT NOT NULL, source TEXT NOT NULL,
                        body TEXT NOT NULL, secret TEXT)
                    """);
            s.execute("""
                    CREATE UNIQUE INDEX IF NOT EXISTS auth_registration_open ON auth_registrations(login_key)
                    WHERE status IN ('审核中','退回修改')
                    """);
            s.execute("""
                    CREATE UNIQUE INDEX IF NOT EXISTS auth_registration_company ON auth_registrations(company_key)
                    WHERE kind<>'找回密码' AND status IN ('审核中','退回修改')
                    """);
            s.execute("""
                    CREATE TABLE IF NOT EXISTS auth_registration_history(
                        id TEXT NOT NULL, revision INTEGER NOT NULL, operator_id TEXT NOT NULL,
                        body TEXT NOT NULL, PRIMARY KEY(id,revision))
                    """);
        }
    }

    List<String> zones() throws SQLException {
        if (dongguanDemo) return List.of(Actor.DONGGUAN);
        var zones = new ArrayList<String>();
        try (var s = db.createStatement(); var rs = s.executeQuery("""
                SELECT DISTINCT json_extract(body,'$.zone') AS zone FROM records
                WHERE kind='companies' AND json_extract(body,'$.type')='产废企业' AND zone<>'' ORDER BY zone
                """)) {
            while (rs.next()) zones.add(rs.getString(1));
        }
        return zones;
    }

    private static String now() {
        return LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"));
    }

    private String next(String kind, String prefix) throws SQLException {
        try (var q = db.prepareStatement("""
                INSERT INTO sequence(kind,last_id) VALUES (?,1) ON CONFLICT(kind)
                DO UPDATE SET last_id=last_id+1 RETURNING last_id
                """)) {
            q.setString(1,kind);
            try (var r = q.executeQuery()) {
                require(r.next(), "编号分配失败", 409);
                return String.format(Locale.ROOT,"%s-2612-%03d",prefix,r.getInt(1));
            }
        }
    }

    private void history(Map<String,Object> form, String operator) throws SQLException {
        try (var q=db.prepareStatement("INSERT INTO auth_registration_history(id,revision,operator_id,body) VALUES(?,?,?,?)")) {
            q.setString(1,text(form.get("id")));
            q.setInt(2,(int)form.get("revision"));
            q.setString(3,operator);
            q.setString(4,json.writeValueAsString(form));
            q.executeUpdate();
        }
    }

    // One canonical company name and credit code must point to the same source, on submission and again at review.
    private Map<String,Object> existing(Map<String,Object> form) throws SQLException {
        Map<String,Object> found = null;
        try (var s = db.createStatement(); var rows = s.executeQuery("SELECT body FROM records WHERE kind='companies'")) {
            while (rows.next()) {
                var org=json.readValue(rows.getString(1),ROW);
                String credit=text(org.get("creditCode"));
                boolean name=key(text(org.get("name"))).equals(key(text(form.get("company"))));
                boolean matched=!credit.isBlank() && credit.equalsIgnoreCase(text(form.get("creditCode")));
                if (!name && !matched) continue;
                boolean sameZone = form.get("zone").equals(org.get("zone"))
                        || dongguanDemo && Actor.DONGGUAN.equals(form.get("zone"))
                        && org.get("zone") instanceof String zone && Actor.DEMO_ZONES.contains(zone);
                require(name && found == null && (matched || credit.isBlank())
                        && sameZone && "产废企业".equals(org.get("type"))
                        && "正常".equals(org.get("status")), "名称、信用代码或属地与档案不一致，请联系属地核实",409);
                found=org;
            }
        }
        return found;
    }

    Map<String,Object> apply(Map<String,Object> form, String hash, boolean recovery) throws SQLException {
        String account=key(text(form.get("account")));
        var login=accounts.findLogin(account);
        String source;
        if (recovery) {
            require(login!=null && !"platform".equals(login.actor().type())
                    && digits(login.actor().phone()).equals(form.get("phone")), "请核对企业账号和登记手机",400);
            var owner=login.actor();
            source=owner.id();
            form.putAll(map("kind","找回密码", "company",owner.company(),"companyId",owner.companyId(),
                    "zone",owner.zone(), "contact",owner.name(),"sourceRevision",owner.revision()));
        } else {
            require(login==null,"该账号已开通，请登录或找回密码",409);
            // Renaming a company login must not make its credit code available for another registration.
            try (var q=db.prepareStatement("""
                    SELECT 1 FROM auth_registrations WHERE kind<>'找回密码' AND status='通过审核'
                    AND login_key=? LIMIT 1
                    """)) {
                q.setString(1,account);
                try (var rs=q.executeQuery()) {
                    require(!rs.next(),"该信用代码已完成核验，请使用原账号登录或找回密码",409);
                }
            }
            require(zones().contains(text(form.get("zone"))),"请选择有效属地");
            var target=existing(form);
            source=target==null?"":text(target.get("id"));
            form.putAll(map("kind",target==null?"新企业注册":"存量认领","acceptedAt",now()));
            // Do not assign a new ID to an existing company.
            if (target==null) form.put("companyId",next("companies","QY"));
            else form.put("zone",target.get("zone"));
        }
        form.putAll(map("id",next("registration","ZR"),"status","审核中","revision",1,"submittedAt",now()));
        try (var q=db.prepareStatement("""
                INSERT OR IGNORE INTO auth_registrations(id,kind,status,login_key,company_key,source,body,secret)
                VALUES(?,?,'审核中',?,?,?,?,?)
                """)) {
            q.setString(1,text(form.get("id")));
            q.setString(2,text(form.get("kind")));
            q.setString(3,account);
            q.setString(4,key(text(form.get("company"))));
            q.setString(5,source);
            q.setString(6,json.writeValueAsString(form));
            q.setString(7,hash);
            require(q.executeUpdate()==1,"该账号或企业已有申请，请使用原受理编号查询",409);
        }
        history(form,text(form.get("id")));
        return receipt(form);
    }

    // Keep the source jurisdiction on the stored application so a changed assignment fails revalidation.
    private Map<String,Object> receipt(Map<String,Object> form) {
        if (!dongguanDemo || !(form.get("zone") instanceof String zone) || !Actor.DEMO_ZONES.contains(zone))
            return form;
        var view = new LinkedHashMap<>(form);
        view.put("zone", Actor.DONGGUAN);
        return view;
    }

    private record Application(Map<String,Object> body, String source, String hash) {}

    private Application request(String id) throws SQLException {
        try (var q=db.prepareStatement("SELECT body,source,secret FROM auth_registrations WHERE id=?")) {
            q.setString(1,id);
            try (var rs=q.executeQuery()) {
                require(rs.next(),"受理编号或申请密码不正确",401);
                return new Application(json.readValue(rs.getString(1),ROW),rs.getString(2),rs.getString(3));
            }
        }
    }

    private void save(Map<String,Object> form, String actor) throws SQLException {
        form.put("revision",(int)form.get("revision")+1);
        try (var q=db.prepareStatement("""
                UPDATE auth_registrations SET body=?, status=?,
                    secret=CASE WHEN ?='通过审核' THEN NULL ELSE secret END WHERE id=?
                """)) {
            q.setString(1,json.writeValueAsString(form));
            q.setString(2,text(form.get("status")));
            q.setString(3,text(form.get("status")));
            q.setString(4,text(form.get("id")));
            q.executeUpdate();
        }
        history(form,actor);
    }

    Map<String,Object> progress(String id, Predicate<String> check, Map<String,Object> changes) throws SQLException {
        var req=request(id);
        var form=req.body();
        String hash=req.hash();
        if ("通过审核".equals(form.get("status"))) {
            var login=accounts.findLogin(key(text(form.get("account"))));
            hash=login!=null && login.actor().id().equals(form.get("boundId"))?login.passwordHash():null;
        }
        require(hash!=null && check.test(hash),"受理编号或申请密码不正确",401);
        if (!changes.isEmpty()) {
            require("退回修改".equals(form.get("status"))
                    && text(form.get("revision")).equals(changes.get("revision")),"申请状态已变，请重新查询",409);
            if (form.containsKey("license")) {
                for (String key:List.of("license","authorization")) {
                    boolean required=text(form.get("note")).matches("(?s).*"+("license".equals(key)?"(营业执照|主体)":"授权")+".*");
                    require(!required || changes.containsKey(key),"请补传"+("license".equals(key)?"营业执照":"授权材料"));
                    if (changes.get(key) instanceof Map<?,?> upload) {
                        var previous=(Map<?,?>)form.get(key);
                        require(!previous.get("sha256").equals(upload.get("sha256")),"更正请上传新版本原件",409);
                        var metadata=new LinkedHashMap<String,Object>();
                        upload.forEach((k,v)->metadata.put((String)k,v));
                        metadata.put("materialVersion",((Number)previous.get("materialVersion")).intValue()+1);
                        form.put(key,metadata);
                    }
                }
                require(!((Map<?,?>)form.get("license")).get("sha256").equals(((Map<?,?>)form.get("authorization")).get("sha256")),
                        "主体和授权应分别上传");
            }
            form.put("contact",changes.get("contact"));
            form.put("address",changes.get("address"));
            form.put("submittedAt",now());
            form.put("status","审核中");
            save(form,id);
        }
        return receipt(form);
    }

    private boolean canReviewAll(Actor actor) throws SQLException {
        accounts.verify(actor);
        require(ADMIN.equals(actor.role()) || "审批员".equals(actor.role()) && !text(actor.zone()).isEmpty(),
                "仅属地审批员可核验",403);
        return ADMIN.equals(actor.role());
    }

    void attachApprovals(Actor actor, List<Map<String,Object>> companies) throws SQLException {
        accounts.verify(actor);
        require(!text(actor.zone()).isEmpty(), "请核对环境局辖区", 403);
        var enterprises = new HashMap<String,Map<String,Object>>();
        for (var company : companies) {
            if (actor.covers(company.get("zone")) && "产废企业".equals(company.get("type")))
                enterprises.put(text(company.get("id")), company);
        }
        // Select only the receipt and timestamps. Applicant identity, login details and review notes stay private.
        try (var q = db.prepareStatement("""
                SELECT id, json_extract(body,'$.companyId'), json_extract(body,'$.submittedAt'),
                       json_extract(body,'$.reviewedAt')
                FROM auth_registrations
                WHERE kind='新企业注册' AND status='通过审核' AND json_extract(body,'$.zone') IN (SELECT value FROM json_each(?))
                """)) {
            q.setString(1,json.writeValueAsString(actor.reviewZones()));
            try (var rows = q.executeQuery()) {
                while (rows.next()) {
                    var company = enterprises.get(rows.getString(2));
                    if (company == null) continue;
                    company.put("registration", map("id",rows.getString(1), "kind","新企业注册",
                            "status","通过审核", "companyId",company.get("id"), "company",company.get("name"),
                            "zone",company.get("zone"), "submittedAt",rows.getString(3), "reviewedAt",rows.getString(4)));
                }
            }
        }
    }

    List<Map<String,Object>> pending(Actor actor) throws SQLException {
        boolean all=canReviewAll(actor);
        var rows=new ArrayList<Map<String,Object>>();
        try (var q=db.prepareStatement("""
                SELECT body FROM auth_registrations WHERE status='审核中'
                AND (? OR json_extract(body,'$.zone') IN (SELECT value FROM json_each(?))) ORDER BY rowid
                """)) {
            q.setBoolean(1,all);
            q.setString(2,json.writeValueAsString(actor.reviewZones()));
            try (var rs=q.executeQuery()) {
                while (rs.next()) rows.add(json.readValue(rs.getString(1),ROW));
            }
        }
        return rows;
    }

    Map<String,Object> review(Actor actor,String id,int revision,String decision,String note) throws SQLException {
        boolean all=canReviewAll(actor);
        var req=request(id);
        var form=req.body();
        require(all || actor.covers(form.get("zone")),"该申请不属于当前辖区",403);
        require("审核中".equals(form.get("status")) && form.get("revision").equals(revision),"申请已更新，请刷新",409);
        require(!"找回密码".equals(form.get("kind")) || !"退回修改".equals(decision),"找回申请应通过或不予通过");
        if ("通过审核".equals(decision)) activate(req);
        form.putAll(map("status",decision,"note",note,"reviewedAt",now(),"reviewer",actor.name()));
        save(form,actor.id());
        try (var q=db.createStatement()) {q.executeUpdate("UPDATE meta SET version=version+1");}
        return form;
    }

    private void activate(Application req) throws SQLException {
        var form=req.body();
        String account=text(form.get("account"));
        if ("找回密码".equals(form.get("kind"))) {
            var login=accounts.findLogin(key(account));
            require(login!=null && login.actor().id().equals(req.source())
                    && login.actor().revision()==Long.parseLong(text(form.get("sourceRevision")))
                    && login.actor().zone().equals(form.get("zone"))
                    && digits(login.actor().phone()).equals(form.get("phone")),"原账号或手机已变更，请拒绝后重新申请",409);
            accounts.change(login.actor(), current -> {
                var a=current.actor();
                var renewed=new Actor(a.id(),a.type(),a.account(),a.name(),a.phone(),a.role(),
                        a.companyId(),a.company(),a.zone(),a.revision()+1,false);
                return new LoginAccount(renewed,req.hash());
            });
            form.put("boundId",req.source());
            return;
        }

        var target=existing(form);
        boolean claim="存量认领".equals(form.get("kind"));
        require(claim ? target!=null && req.source().equals(target.get("id"))
                        && form.get("zone").equals(target.get("zone")) : target==null,
                "企业档案已变化，请拒绝后重新提交",409);
        String companyId=claim?req.source():text(form.get("companyId"));
        if (claim) {
            // Preserve the enterprise owner's original login and credentials.
            try (var q=db.prepareStatement("""
                    INSERT INTO revisions(version,id,previous)
                    SELECT (SELECT version+1 FROM meta),id,body FROM records WHERE id=?
                    """)) {
                q.setString(1,companyId);
                q.executeUpdate();
            }
            target.put("creditCode",form.get("creditCode"));
            try (var q=db.prepareStatement("UPDATE records SET body=? WHERE id=?")) {
                q.setString(1,json.writeValueAsString(target));
                q.setString(2,companyId);
                q.executeUpdate();
            }
        } else {
            var org=map("id",companyId,"name",form.get("company"),"creditCode",form.get("creditCode"),
                    "zone",form.get("zone"),"type","产废企业","status","正常","contact",form.get("contact"),
                    "address",form.get("address"),"phone",form.get("phone"),"date",TODAY);
            try (var q=db.prepareStatement("""
                    INSERT INTO records(kind,id,position,body) VALUES('companies',?,(SELECT version+1 FROM meta),?)
                    """)) {
                q.setString(1,companyId);
                q.setString(2,json.writeValueAsString(org));
                q.executeUpdate();
            }
        }
        if (form.get("license") instanceof Map<?,?> license) {
            var evidence=cn.waste.regulation.domain.model.Evidence.from(companyId,map("name",license.get("name"),"dataURL",license.get("dataURL")));
            String fileId=text(license.get("id"));
            try(var statement=db.prepareStatement("INSERT OR IGNORE INTO attachments(id,batch,name,mime,hash,content) VALUES(?,?,?,?,?,?)")) {
                statement.setString(1,fileId); statement.setString(2,companyId);
                statement.setString(3,evidence.name()); statement.setString(4,evidence.mime());
                statement.setString(5,evidence.hash()); statement.setBytes(6,evidence.content());
                if(statement.executeUpdate()==0) {
                    try(var existing=db.prepareStatement("SELECT id FROM attachments WHERE batch=? AND hash=?")) {
                        existing.setString(1,companyId); existing.setString(2,evidence.hash());
                        try(var rows=existing.executeQuery()) { require(rows.next(),"原件未成功保存",409);fileId=rows.getString(1); }
                    }
                }
            }
            var material=map("id",fileId,"name",evidence.name(),"purpose","营业执照","role","企业经办人",
                    "sha256",evidence.hash(),"materialNo",license.get("materialNo"),"materialVersion",license.get("materialVersion"),
                    "screening",license.get("screening"),"verification","核验通过","verificationAt",now(),
                    "time",license.get("time"),"note","沿用入驻核验 "+form.get("id"));
            try(var statement=db.prepareStatement("UPDATE records SET body=json_set(body,'$.registrationLicense',json(?)) WHERE kind='companies' AND id=?")) {
                statement.setString(1,json.writeValueAsString(material)); statement.setString(2,companyId);
                require(statement.executeUpdate()==1,"未能关联入驻材料",409);
            }
        }
        String userId=claim?"YG-"+UUID.randomUUID():companyId;
        try (var q=db.prepareStatement("""
                INSERT INTO auth_accounts(id,source_id,type,account,login_key,custom_name,initial,
                      password_hash,employee_name,employee_phone,employee_role)
                VALUES(?,?,?,?,?,1,0,?,?,?,?)
                """)) {
            q.setString(1,userId);
            q.setString(2,companyId);
            q.setString(3,claim?"employee":"company");
            q.setString(4,account);
            q.setString(5,key(account));
            q.setString(6,req.hash());
            q.setString(7,claim?text(form.get("contact")):null);
            q.setString(8,claim?text(form.get("phone")):null);
            q.setString(9,claim?"企业经办人":null);
            q.executeUpdate();
        }
        form.put("companyId",companyId);
        form.put("boundId",userId);
    }
}
