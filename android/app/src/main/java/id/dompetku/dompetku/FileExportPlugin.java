package id.dompetku.dompetku;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Base64;
import androidx.annotation.RequiresApi;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;

@CapacitorPlugin(name = "FileExport")
public class FileExportPlugin extends Plugin {

    private static final String DEFAULT_MIME =
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    private static final String EXPORT_SUBFOLDER = "Dompetku";
    private static final int MAX_EXPORT_BYTES = 25 * 1024 * 1024;
    private final Set<String> allowedExportUris = Collections.synchronizedSet(new HashSet<>());

    @Override
    public void load() {
        super.load();
        clearCachedExports(getContext());
    }

    private static void clearCachedExports(Context context) {
        if (context == null) return;
        File cacheDir = new File(context.getCacheDir(), "exports");
        File[] files = cacheDir.listFiles();
        if (files == null) return;
        for (File file : files) {
            if (file.isFile()) {
                //noinspection ResultOfMethodCallIgnored
                file.delete();
            }
        }
    }

    @PluginMethod
    public void saveBase64File(PluginCall call) {
        String rawName = call.getString("fileName", "Dompetku_Laporan.xlsx");
        String base64Data = call.getString("base64Data");

        if (base64Data == null || base64Data.isEmpty()) {
            call.reject("Data berkas kosong.");
            return;
        }

        final String safeFileName = sanitizeFileName(rawName);
        final String safeMime = DEFAULT_MIME;

        final byte[] bytes;
        try {
            bytes = Base64.decode(base64Data, Base64.DEFAULT);
        } catch (IllegalArgumentException err) {
            call.reject("Format data berkas tidak valid.", err);
            return;
        }

        if (bytes.length == 0 || bytes.length > MAX_EXPORT_BYTES) {
            call.reject("Ukuran berkas melebihi batas yang didukung.");
            return;
        }

        try {
            Context context = getContext();
            JSObject result = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                ? saveWithMediaStore(context, safeFileName, safeMime, bytes)
                : saveLegacyAndroid(context, safeFileName, safeMime, bytes);
            String savedUri = result.getString("uri");
            if (savedUri != null && !savedUri.isEmpty()) {
                allowedExportUris.add(savedUri);
            }
            call.resolve(result);
        } catch (Exception err) {
            call.reject("Gagal menyimpan berkas ke penyimpanan perangkat.", err);
        }
    }

    @PluginMethod
    public void openOrShareFile(PluginCall call) {
        String uriString = call.getString("uri");
        String title = call.getString("title", "Laporan Keuangan Dompetku");

        if (uriString == null || !uriString.startsWith("content://") || !allowedExportUris.contains(uriString)) {
            call.reject("URI berkas tidak valid.");
            return;
        }

        Uri contentUri = Uri.parse(uriString);
        String safeMime = DEFAULT_MIME;

        Intent viewIntent = new Intent(Intent.ACTION_VIEW);
        viewIntent.setDataAndType(contentUri, safeMime);
        viewIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

        Intent viewChooser = Intent.createChooser(viewIntent, title);
        viewChooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);

        try {
            getContext().startActivity(viewChooser);
            call.resolve();
        } catch (ActivityNotFoundException noViewer) {
            Intent shareIntent = new Intent(Intent.ACTION_SEND);
            shareIntent.setType(safeMime);
            shareIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
            shareIntent.putExtra(Intent.EXTRA_SUBJECT, title);
            shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

            Intent chooser = Intent.createChooser(shareIntent, title);
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try {
                getContext().startActivity(chooser);
                call.resolve();
            } catch (Exception err) {
                call.reject("Tidak ada aplikasi untuk membuka berkas Excel.", err);
            }
        }
    }

    @RequiresApi(api = Build.VERSION_CODES.Q)
    private JSObject saveWithMediaStore(
        Context context,
        String fileName,
        String mimeType,
        byte[] bytes
    ) throws IOException {
        ContentResolver resolver = context.getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.Downloads.DISPLAY_NAME, fileName);
        values.put(MediaStore.Downloads.MIME_TYPE, mimeType);
        values.put(
            MediaStore.Downloads.RELATIVE_PATH,
            Environment.DIRECTORY_DOWNLOADS + File.separator + EXPORT_SUBFOLDER
        );
        values.put(MediaStore.Downloads.IS_PENDING, 1);

        Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
        if (uri == null) {
            throw new IOException("MediaStore menolak pembuatan berkas di folder Download.");
        }

        try {
            try (OutputStream out = resolver.openOutputStream(uri, "w")) {
                if (out == null) {
                    throw new IOException("Tidak dapat membuka stream tulis MediaStore.");
                }
                out.write(bytes);
                out.flush();
            }

            ContentValues readyValues = new ContentValues();
            readyValues.put(MediaStore.Downloads.IS_PENDING, 0);
            resolver.update(uri, readyValues, null, null);
        } catch (Exception err) {
            try {
                resolver.delete(uri, null, null);
            } catch (Exception ignored) {
                // Best-effort cleanup of pending row
            }
            if (err instanceof IOException) {
                throw (IOException) err;
            }
            throw new IOException("Gagal menulis berkas ke folder Download.", err);
        }

        String resolvedName = queryDisplayName(resolver, uri, fileName);
        JSObject result = new JSObject();
        result.put("uri", uri.toString());
        result.put("fileName", resolvedName);
        result.put("savedPath", "Download/" + EXPORT_SUBFOLDER + "/" + resolvedName);
        return result;
    }

    @SuppressWarnings("deprecation")
    private JSObject saveLegacyAndroid(
        Context context,
        String fileName,
        String mimeType,
        byte[] bytes
    ) throws IOException {
        boolean hasLegacyWritePerm =
            ContextCompat.checkSelfPermission(context, Manifest.permission.WRITE_EXTERNAL_STORAGE) ==
            PackageManager.PERMISSION_GRANTED;

        File targetDir;
        String displayPrefix;
        if (hasLegacyWritePerm) {
            File publicDownloads = Environment.getExternalStoragePublicDirectory(
                Environment.DIRECTORY_DOWNLOADS
            );
            targetDir = new File(publicDownloads, EXPORT_SUBFOLDER);
            displayPrefix = "Download/" + EXPORT_SUBFOLDER + "/";
        } else {
            File appDownloads = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
            if (appDownloads == null) {
                appDownloads = new File(context.getCacheDir(), "exports");
            }
            targetDir = new File(appDownloads, EXPORT_SUBFOLDER);
            displayPrefix = "Android/data/" + context.getPackageName() + "/files/Download/" + EXPORT_SUBFOLDER + "/";
        }

        if (!targetDir.exists() && !targetDir.mkdirs()) {
            throw new IOException("Gagal membuat folder penyimpanan.");
        }

        File outFile = resolveUniqueFile(targetDir, fileName);
        try (FileOutputStream fos = new FileOutputStream(outFile)) {
            fos.write(bytes);
            fos.flush();
        }

        if (hasLegacyWritePerm) {
            MediaScannerConnection.scanFile(
                context,
                new String[] { outFile.getAbsolutePath() },
                new String[] { mimeType },
                null
            );
        }

        // Mirror to cache/exports so FileProvider (cache-path only) can safely open/share it.
        File cacheDir = new File(context.getCacheDir(), "exports");
        if (!cacheDir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            cacheDir.mkdirs();
        }
        File shareCopy = new File(cacheDir, outFile.getName());
        try (FileOutputStream fos = new FileOutputStream(shareCopy)) {
            fos.write(bytes);
            fos.flush();
        }

        Uri contentUri = FileProvider.getUriForFile(
            context,
            context.getPackageName() + ".fileprovider",
            shareCopy
        );

        JSObject result = new JSObject();
        result.put("uri", contentUri.toString());
        result.put("fileName", outFile.getName());
        result.put("savedPath", displayPrefix + outFile.getName());
        return result;
    }

    private static String queryDisplayName(ContentResolver resolver, Uri uri, String fallback) {
        try (Cursor cursor = resolver.query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    String name = cursor.getString(idx);
                    if (name != null && !name.trim().isEmpty()) {
                        return name.trim();
                    }
                }
            }
        } catch (Exception ignored) {
            // Fall back to requested file name
        }
        return fallback;
    }

    private static File resolveUniqueFile(File dir, String fileName) {
        File candidate = new File(dir, fileName);
        if (!candidate.exists()) {
            return candidate;
        }
        int dot = fileName.lastIndexOf('.');
        String base = dot > 0 ? fileName.substring(0, dot) : fileName;
        String ext = dot > 0 ? fileName.substring(dot) : "";
        for (int i = 1; i <= 999; i++) {
            File next = new File(dir, base + " (" + i + ")" + ext);
            if (!next.exists()) {
                return next;
            }
        }
        return new File(dir, base + "_" + System.currentTimeMillis() + ext);
    }

    private static String sanitizeFileName(String raw) {
        if (raw == null) return "Dompetku_Laporan.xlsx";
        String cleaned = raw
            .replace('\\', '_')
            .replace('/', '_')
            .replaceAll("[^a-zA-Z0-9._\\- ]", "_")
            .trim();
        while (cleaned.startsWith(".")) {
            cleaned = cleaned.substring(1);
        }
        if (cleaned.isEmpty()) {
            return "Dompetku_Laporan.xlsx";
        }
        if (!cleaned.toLowerCase().endsWith(".xlsx")) {
            cleaned = cleaned + ".xlsx";
        }
        return cleaned;
    }
}
