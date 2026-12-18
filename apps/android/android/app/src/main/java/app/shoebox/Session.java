package app.shoebox;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONObject;

/**
 * The app's own sign-in (spec 10), kept encrypted with a key that never
 * leaves Android's secure key store (architecture pattern 12). It is a
 * separate sign-in from the web view's, so refreshing one never signs the
 * other out.
 */
final class Session {
    private static final String PREFS = "shoebox_session";
    private static final String KEY_ALIAS = "shoebox_session";
    private static final String FIELD = "session";

    final String site;
    final String email;
    final String accessToken;
    final String refreshToken;
    /** Seconds since 1970, when the access token stops working. */
    final long expiresAt;

    Session(String site, String email, String accessToken, String refreshToken, long expiresAt) {
        this.site = site;
        this.email = email;
        this.accessToken = accessToken;
        this.refreshToken = refreshToken;
        this.expiresAt = expiresAt;
    }

    Session withTokens(String accessToken, String refreshToken, long expiresAt) {
        return new Session(site, email, accessToken, refreshToken, expiresAt);
    }

    /** True when the access token runs out within a minute, so refresh it first. */
    boolean expiresSoon() {
        return expiresAt - 60 < System.currentTimeMillis() / 1000;
    }

    static synchronized Session load(Context context) {
        String stored = prefs(context).getString(FIELD, null);
        if (stored == null) return null;
        try {
            byte[] all = Base64.decode(stored, Base64.NO_WRAP);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, all, 0, 12));
            byte[] plain = cipher.doFinal(all, 12, all.length - 12);
            JSONObject json = new JSONObject(new String(plain, StandardCharsets.UTF_8));
            return new Session(
                    json.getString("site"),
                    json.optString("email"),
                    json.getString("accessToken"),
                    json.getString("refreshToken"),
                    json.optLong("expiresAt"));
        } catch (Exception e) {
            // A key lost after a phone reset: connecting again fixes it.
            clear(context);
            return null;
        }
    }

    synchronized void save(Context context) {
        try {
            JSONObject json = new JSONObject()
                    .put("site", site)
                    .put("email", email)
                    .put("accessToken", accessToken)
                    .put("refreshToken", refreshToken)
                    .put("expiresAt", expiresAt);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key());
            byte[] iv = cipher.getIV();
            byte[] sealed = cipher.doFinal(json.toString().getBytes(StandardCharsets.UTF_8));
            byte[] all = new byte[iv.length + sealed.length];
            System.arraycopy(iv, 0, all, 0, iv.length);
            System.arraycopy(sealed, 0, all, iv.length, sealed.length);
            prefs(context).edit().putString(FIELD, Base64.encodeToString(all, Base64.NO_WRAP)).apply();
        } catch (Exception e) {
            throw new IllegalStateException("Couldn't store the sign-in", e);
        }
    }

    static synchronized void clear(Context context) {
        prefs(context).edit().remove(FIELD).apply();
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(KEY_ALIAS)) return (SecretKey) store.getKey(KEY_ALIAS, null);
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(
                        KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .build());
        return generator.generateKey();
    }
}
