package com.letstodo.app;
import static org.junit.Assert.*;
import org.junit.Test;
import org.json.JSONObject;

public class PinProtectionTest {
    @Test public void savesVerifiesAndChangesPinAcrossRestart() throws Exception {
        PinProtection pin = new PinProtection(new JSONObject());
        assertFalse(pin.status().getBoolean("hasPin"));
        assertFalse(pin.setPin("12").getBoolean("ok"));
        assertTrue(pin.setPin("1234").getBoolean("ok"));
        pin = new PinProtection(new JSONObject(pin.config.toString()));
        assertTrue(pin.status().getBoolean("hasPin"));
        assertFalse(pin.verify("9999", 1000).getBoolean("ok"));
        assertTrue(pin.verify("1234", 1001).getBoolean("ok"));
        assertTrue(pin.setPin("654321").getBoolean("ok"));
        assertFalse(pin.verify("1234", 1002).getBoolean("ok"));
        assertTrue(pin.verify("654321", 1003).getBoolean("ok"));
        assertFalse(pin.setEnabled(false).getBoolean("enabled"));
        assertTrue(pin.setEnabled(true).getBoolean("enabled"));
    }
    @Test public void rateLimitSurvivesRestart() throws Exception {
        PinProtection pin = new PinProtection(new JSONObject()); pin.setPin("1234");
        for (int i = 0; i < 5; i++) assertFalse(pin.verify("0000", 1000).getBoolean("ok"));
        pin = new PinProtection(new JSONObject(pin.config.toString()));
        assertEquals(30, pin.verify("1234", 1001).getInt("retryAfter"));
        assertTrue(pin.verify("1234", 31001).getBoolean("ok"));
    }
}
