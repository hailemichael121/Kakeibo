package com.kakeibo.app;

import android.Manifest;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.os.Build;
import android.provider.Telephony;
import android.telephony.SmsMessage;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

@CapacitorPlugin(
    name = "KakeiboSmsInbox",
    permissions = {
        @Permission(strings = { Manifest.permission.RECEIVE_SMS }, alias = "receiveSms"),
        @Permission(strings = { Manifest.permission.READ_SMS }, alias = "readSms"),
    }
)
public class KakeiboSmsInboxPlugin extends Plugin {
    private static final String SMS_PERMISSION = "receiveSms";
    private BroadcastReceiver smsReceiver;
    private boolean listening;

    private JSObject permissionState() {
        JSObject result = new JSObject();
        boolean supported = getContext().getPackageManager().hasSystemFeature(PackageManager.FEATURE_TELEPHONY);
        boolean receive = permissionGranted(Manifest.permission.RECEIVE_SMS);
        boolean read = permissionGranted(Manifest.permission.READ_SMS);
        result.put("supported", supported);
        result.put("receiveSms", receive);
        result.put("readSms", read);
        return result;
    }

    @PluginMethod
    public void checkPermissions(PluginCall call) {
        call.resolve(permissionState());
    }

    @PluginMethod
    public void requestPermissions(PluginCall call) {
        if (hasAllSmsPermissions()) {
            call.resolve(permissionState());
            return;
        }
        requestPermissionForAliases(new String[] { SMS_PERMISSION, "readSms" }, call, "permissionsCallback");
    }

    @PermissionCallback
    private void permissionsCallback(PluginCall call) {
        call.resolve(permissionState());
    }

    @PluginMethod
    public void setListening(PluginCall call) {
        boolean enabled = call.getBoolean("enabled", false);
        if (enabled && !hasAllSmsPermissions()) {
            call.reject("SMS permission not granted");
            return;
        }
        listening = enabled;
        if (enabled) {
            registerSmsReceiver();
        } else {
            unregisterSmsReceiver();
        }
        JSObject result = new JSObject();
        result.put("enabled", listening);
        call.resolve(result);
    }

    private boolean hasAllSmsPermissions() {
        return permissionGranted(Manifest.permission.RECEIVE_SMS) && permissionGranted(Manifest.permission.READ_SMS);
    }

    private boolean permissionGranted(String permission) {
        return ContextCompat.checkSelfPermission(getContext(), permission) == PackageManager.PERMISSION_GRANTED;
    }

  private void registerSmsReceiver() {
        if (smsReceiver != null) {
            return;
        }
        smsReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (!listening || intent == null) {
                    return;
                }
                StringBuilder body = new StringBuilder();
                String sender = "";
                for (SmsMessage message : Telephony.Sms.Intents.getMessagesFromIntent(intent)) {
                    if (message == null) {
                        continue;
                    }
                    if (sender.isEmpty()) {
                        sender = message.getDisplayOriginatingAddress() == null ? "" : message.getDisplayOriginatingAddress();
                    }
                    body.append(message.getMessageBody());
                }
                if (body.length() == 0) {
                    return;
                }
                JSObject payload = new JSObject();
                payload.put("sender", sender);
                payload.put("body", body.toString());
                payload.put("receivedAt", isoUtcNow());
                notifyListeners("smsReceived", payload);
            }
        };
        IntentFilter filter = new IntentFilter(Telephony.Sms.Intents.SMS_RECEIVED_ACTION);
        filter.setPriority(IntentFilter.SYSTEM_HIGH_PRIORITY);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                getContext().registerReceiver(smsReceiver, filter, Context.RECEIVER_EXPORTED);
            } else {
                getContext().registerReceiver(smsReceiver, filter);
            }
        } catch (RuntimeException error) {
            smsReceiver = null;
            listening = false;
        }
    }

    private static String isoUtcNow() {
        SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        format.setTimeZone(TimeZone.getTimeZone("UTC"));
        return format.format(new Date());
    }

    private void unregisterSmsReceiver() {
        if (smsReceiver == null) {
            return;
        }
        try {
            getContext().unregisterReceiver(smsReceiver);
        } catch (IllegalArgumentException ignored) {
            // Receiver was already unregistered.
        }
        smsReceiver = null;
    }

    @Override
    protected void handleOnDestroy() {
        unregisterSmsReceiver();
        super.handleOnDestroy();
    }
}