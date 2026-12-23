package com.cruelwinter.orbithomestead;

import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.BatteryManager;
import android.os.Build;
import android.os.PowerManager;
import android.os.Process;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedReader;
import java.io.FileReader;

// What the phone itself says about its load, for the game's performance reports: how hot it
// is running, whether it is holding its processor back, and how fast each core is clocked.
@CapacitorPlugin(name = "DeviceLoad")
public class DeviceLoadPlugin extends Plugin {
    // One reading. Anything the phone will not give is left out.
    //   thermal   0 none, 1 light, 2 moderate, 3 severe, 4 critical, 5 emergency, 6 shutdown
    //   headroom  how close the phone is to holding back hard (1.0 is the severe mark), looking 10 s ahead
    //   battery   battery temperature in degrees C
    //   cpuMs     processor time this app's own process has used since it started
    //   cores     for each core, its clock speed now as a percent of its top speed
    @PluginMethod
    public void read(PluginCall call) {
        JSObject out = new JSObject();
        Context ctx = getContext();
        PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
        if (pm != null && Build.VERSION.SDK_INT >= 29) out.put("thermal", pm.getCurrentThermalStatus());
        if (pm != null && Build.VERSION.SDK_INT >= 30) {
            float h = pm.getThermalHeadroom(10);
            if (!Float.isNaN(h)) out.put("headroom", Math.round(h * 100) / 100.0);
        }
        Intent batt = ctx.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        if (batt != null) {
            int t = batt.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, Integer.MIN_VALUE);
            if (t != Integer.MIN_VALUE) out.put("battery", t / 10.0);
        }
        out.put("cpuMs", Process.getElapsedCpuTime());
        JSArray cores = new JSArray();
        int n = Runtime.getRuntime().availableProcessors();
        for (int i = 0; i < n; i++) {
            long now = number("/sys/devices/system/cpu/cpu" + i + "/cpufreq/scaling_cur_freq");
            long top = number("/sys/devices/system/cpu/cpu" + i + "/cpufreq/cpuinfo_max_freq");
            // whole percent, so the value is an int and needs no special handling
            if (now > 0 && top > 0) cores.put((int) Math.round(now * 100.0 / top));
        }
        if (cores.length() > 0) out.put("cores", cores);
        call.resolve(out);
    }

    private static long number(String path) {
        try (BufferedReader r = new BufferedReader(new FileReader(path))) {
            return Long.parseLong(r.readLine().trim());
        } catch (Exception e) {
            return -1;
        }
    }
}
