package com.letstodo.app;
import static org.junit.Assert.*;
import org.junit.Test;
import org.json.JSONObject;
import java.io.*;

public class AndroidUpdateTest {
    private JSONObject manifest() throws Exception {
        return new JSONObject().put("schemaVersion",1).put("applicationId","com.letstodo.app")
            .put("version","0.2.0").put("versionCode",2001).put("minSdk",24).put("size",123)
            .put("sha256",new String(new char[64]).replace('\0','a'))
            .put("url","https://github.com/Leonid-ux/lets-todo/releases/download/v0.2.0/Lets-Todo-0.2.0-android.apk");
    }
    @Test public void acceptsExpectedReleaseAndRejectsOtherDownloads() throws Exception {
        assertEquals(2001, new AndroidUpdateInfo(manifest(),"Leonid-ux/lets-todo","com.letstodo.app").versionCode);
        for (String url : new String[]{"http://github.com/x.apk", "https://evil.example/x.apk", manifest().getString("url")+"?redirect=evil"}) {
            try { new AndroidUpdateInfo(manifest().put("url",url),"Leonid-ux/lets-todo","com.letstodo.app"); fail(url); }
            catch (IllegalArgumentException expected) {}
        }
        try { new AndroidUpdateInfo(manifest().put("applicationId","other.app"),"Leonid-ux/lets-todo","com.letstodo.app"); fail(); }
        catch (IllegalArgumentException expected) {}
        try { new AndroidUpdateInfo(manifest().put("sha256","invalid"),"Leonid-ux/lets-todo","com.letstodo.app"); fail(); }
        catch (IllegalArgumentException expected) {}
    }
    @Test public void checksHashesAndSigningIdentity() throws Exception {
        File file=File.createTempFile("lets-update-", ".apk");
        try {
            try (FileOutputStream stream=new FileOutputStream(file)) { stream.write(new byte[]{1,2,3}); }
            String before=UpdateSecurity.sha256(file);
            try (FileOutputStream stream=new FileOutputStream(file)) { stream.write(new byte[]{1,2,4}); }
            assertNotEquals(before,UpdateSecurity.sha256(file));
        } finally { file.delete(); }
        assertTrue(UpdateSecurity.sameSigners(new byte[][]{{1,2}},new byte[][]{{1,2}}));
        assertFalse(UpdateSecurity.sameSigners(new byte[][]{{1,2}},new byte[][]{{3,4}}));
        assertFalse(UpdateSecurity.sameSigners(new byte[0][],new byte[0][]));
    }
}
