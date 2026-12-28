package com.storynest.reader;
import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.speech.tts.*;
import android.util.Base64;
import android.webkit.*;
import java.io.*;
import java.util.Locale;

public class Main extends Activity {
  WebView web; TextToSpeech tts; ValueCallback<Uri[]> picking; byte[] saving;
  void js(final String s) { web.post(new Runnable() { public void run() { web.evaluateJavascript(s, null); } }); }

  protected void onCreate(Bundle b) {
    super.onCreate(b);
    web = new WebView(this);
    setContentView(web);
    web.getSettings().setJavaScriptEnabled(true);
    web.getSettings().setDomStorageEnabled(true);
    web.addJavascriptInterface(this, "SN");
    web.setWebViewClient(new WebViewClient() {
      public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
        if (!"app.storynest".equals(r.getUrl().getHost())) return null;
        try { return new WebResourceResponse("text/html", "UTF-8", getAssets().open("index.html")); }
        catch (IOException e) { return null; }
      }
    });
    web.setWebChromeClient(new WebChromeClient() {
      public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
        if (picking != null) picking.onReceiveValue(null);
        picking = cb;
        Intent i = new Intent(Intent.ACTION_GET_CONTENT).setType("*/*").addCategory(Intent.CATEGORY_OPENABLE);
        startActivityForResult(i, 1);
        return true;
      }
    });
    tts = new TextToSpeech(this, new TextToSpeech.OnInitListener() { public void onInit(int s) {} });
    tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
      public void onStart(String id) {}
      public void onDone(String id) { js("snTts('" + id + "',true)"); }
      public void onError(String id) { js("snTts('" + id + "',false)"); }
    });
    web.loadUrl("https://app.storynest/index.html");
  }

  @JavascriptInterface public void speak(String id, String text, String lang, float rate, float pitch) {
    if (tts.setLanguage(Locale.forLanguageTag(lang)) < 0) { js("snTts('" + id + "',false)"); return; }
    tts.setSpeechRate(rate); tts.setPitch(pitch);
    tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, id);
  }
  @JavascriptInterface public void stop() { tts.stop(); }
  @JavascriptInterface public void save(String name, String data) {
    saving = Base64.decode(data, Base64.DEFAULT);
    startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("application/octet-stream")
      .addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE, name), 2);
  }

  protected void onActivityResult(int code, int result, Intent data) {
    Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
    if (code == 1 && picking != null) { picking.onReceiveValue(uri == null ? null : new Uri[] { uri }); picking = null; }
    if (code == 2 && uri != null) {
      try (OutputStream o = getContentResolver().openOutputStream(uri)) { o.write(saving); }
      catch (IOException e) { android.widget.Toast.makeText(this, "Save failed", 1).show(); }
    }
  }

  public void onBackPressed() {
    web.evaluateJavascript("!!(window.snBack&&window.snBack())", new ValueCallback<String>() {
      public void onReceiveValue(String closed) {
        if ("true".equals(closed)) return;
        if (web.canGoBack()) web.goBack(); else finish();
      }
    });
  }
  protected void onDestroy() { tts.shutdown(); super.onDestroy(); }
}
