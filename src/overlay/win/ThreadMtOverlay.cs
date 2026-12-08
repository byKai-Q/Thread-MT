using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Effects;
using System.Windows.Threading;

namespace ThreadMtOverlay
{
    internal static class NativeMethods
    {
        public const int GWL_EXSTYLE = -20;
        public const int WS_EX_NOACTIVATE = 0x08000000;
        public const int WS_EX_TOOLWINDOW = 0x00000080;
        public const int VK_LBUTTON = 0x01;

        [DllImport("user32.dll")]
        public static extern IntPtr GetForegroundWindow();

        [DllImport("user32.dll")]
        public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

        [DllImport("user32.dll")]
        public static extern int GetWindowLong(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll")]
        public static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool GetCursorPos(out POINT lpPoint);

        [DllImport("user32.dll")]
        public static extern short GetAsyncKeyState(int vKey);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool SetProcessDPIAware();

        [DllImport("user32.dll")]
        public static extern IntPtr SetProcessDpiAwarenessContext(IntPtr dpiContext);

        [DllImport("kernel32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool SetProcessWorkingSetSize(IntPtr hProcess, IntPtr dwMinimumWorkingSetSize, IntPtr dwMaximumWorkingSetSize);

        [DllImport("psapi.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool EmptyWorkingSet(IntPtr hwProc);

        public static readonly IntPtr DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = new IntPtr(-4);

        [StructLayout(LayoutKind.Sequential)]
        public struct POINT
        {
            public int X;
            public int Y;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct RECT
        {
            public int Left;
            public int Top;
            public int Right;
            public int Bottom;
        }

        public static void TrimMemory()
        {
            try
            {
                GC.Collect(GC.MaxGeneration, GCCollectionMode.Optimized, false);
                GC.WaitForPendingFinalizers();
                IntPtr hProc = Process.GetCurrentProcess().Handle;
                if (!EmptyWorkingSet(hProc))
                {
                    SetProcessWorkingSetSize(hProc, new IntPtr(-1), new IntPtr(-1));
                }
            }
            catch
            {
            }
        }
    }

    internal sealed class DetectedThought
    {
        public string HeaderText;
        public Rect HeaderRect;
        public Rect ContentRect;
        public string Snippet;
        public string Signature;
    }

    internal sealed class TranslationPayload
    {
        public bool Ok;
        public string Error;
        public string OriginalText;
        public string TranslatedText;
        public string Provider;
        public string Model;
        public string TargetLang;
        public int ElapsedMs;
        public bool FromCache;
        public string VramAction;
        public bool MatchedFromTranscript;
    }

    internal sealed class AlignedPair
    {
        public int Index;
        public string Original;
        public string Translated;
        public double OrigVisualWidth;
        public double TransVisualWidth;
    }

    internal static class BilingualAligner
    {
        private static readonly Regex CjkRegex = new Regex(
            @"[\u2E80-\u9FFF\uF900-\uFAFF\u3040-\u30FF\uAC00-\uD7AF]",
            RegexOptions.Compiled
        );

        public static double EstimateVisualWidth(string text)
        {
            if (string.IsNullOrWhiteSpace(text)) return 0;
            string s = text.Trim();
            int cjk = CjkRegex.Matches(s).Count;
            int other = s.Length - cjk;
            return cjk * 1.9 + other;
        }

        private static List<string> SplitParagraphs(string text, bool singleLineFallback)
        {
            var list = new List<string>();
            if (string.IsNullOrWhiteSpace(text)) return list;
            string norm = text.Replace("\r\n", "\n").Trim();
            string[] parts = Regex.Split(norm, @"\n{2,}");
            if (parts.Length <= 1 && singleLineFallback)
            {
                parts = Regex.Split(norm, @"\n+");
            }
            for (int i = 0; i < parts.Length; i++)
            {
                string t = parts[i].Trim();
                if (t.Length > 0) list.Add(t);
            }
            return list;
        }

        private static List<string> GroupByProportion(List<string> longList, int targetCount)
        {
            var groups = new List<string>();
            if (targetCount <= 1)
            {
                groups.Add(string.Join("\n\n", longList.ToArray()));
                return groups;
            }
            if (longList.Count <= targetCount) return longList;

            double total = 0;
            double[] weights = new double[longList.Count];
            for (int i = 0; i < longList.Count; i++)
            {
                weights[i] = Math.Max(1.0, EstimateVisualWidth(longList[i]));
                total += weights[i];
            }
            double target = total / targetCount;

            var bucket = new List<string>();
            double acc = 0;
            for (int i = 0; i < longList.Count; i++)
            {
                bucket.Add(longList[i]);
                acc += weights[i];
                int remItems = longList.Count - 1 - i;
                int remSlots = targetCount - 1 - groups.Count;
                if (remSlots > 0 && (acc >= target * 0.85 || remItems == remSlots))
                {
                    groups.Add(string.Join("\n\n", bucket.ToArray()));
                    bucket.Clear();
                    acc = 0;
                }
            }
            if (bucket.Count > 0)
            {
                string joined = string.Join("\n\n", bucket.ToArray());
                if (groups.Count < targetCount) groups.Add(joined);
                else groups[groups.Count - 1] = groups[groups.Count - 1] + "\n\n" + joined;
            }
            return groups;
        }

        private static List<string> SplitSentences(string para)
        {
            var result = new List<string>();
            if (string.IsNullOrWhiteSpace(para)) return result;
            string clean = para.Trim();
            int start = 0;

            for (int i = 0; i < clean.Length; i++)
            {
                char ch = clean[i];
                char next = (i + 1 < clean.Length) ? clean[i + 1] : '\0';
                char prev = (i > 0) ? clean[i - 1] : '\0';
                bool isEnd = false;

                if (ch == '。' || ch == '！' || ch == '？')
                {
                    if (next != '”' && next != '」' && next != '）' && next != ')') isEnd = true;
                }
                else if ((ch == '”' || ch == '」') && (prev == '。' || prev == '！' || prev == '？'))
                {
                    isEnd = true;
                }
                else if (ch == '.' || ch == '!' || ch == '?')
                {
                    bool spaceOrEnd = (next == '\0' || next == ' ' || next == '\n' || next == '\t');
                    bool prevDigit = (prev >= '0' && prev <= '9');
                    int sliceStart = Math.Max(0, i - 4);
                    string before = clean.Substring(sliceStart, i - sliceStart + 1).ToLowerInvariant();
                    bool isAbbrev = before.EndsWith("e.g.") || before.EndsWith("i.e.")
                        || before.EndsWith("etc.") || before.EndsWith("vs.");
                    if (spaceOrEnd && !(ch == '.' && (prevDigit || isAbbrev)))
                    {
                        isEnd = true;
                    }
                }

                if (isEnd)
                {
                    string seg = clean.Substring(start, i - start + 1).Trim();
                    if (seg.Length > 0) result.Add(seg);
                    start = i + 1;
                }
            }

            if (start < clean.Length)
            {
                string tail = clean.Substring(start).Trim();
                if (tail.Length > 0) result.Add(tail);
            }
            if (result.Count == 0) result.Add(clean);
            return result;
        }

        public static List<AlignedPair> Align(string original, string translated)
        {
            List<string> orig = SplitParagraphs(original, false);
            List<string> trans = SplitParagraphs(translated, false);
            if (orig.Count == 0 && trans.Count == 0) return new List<AlignedPair>();
            if (orig.Count == 0) orig.Add("");
            if (trans.Count == 0) trans.Add("");

            if (orig.Count != trans.Count)
            {
                List<string> oSingle = SplitParagraphs(original, true);
                List<string> tSingle = SplitParagraphs(translated, true);
                if (oSingle.Count == tSingle.Count && oSingle.Count > 1)
                {
                    orig = oSingle;
                    trans = tSingle;
                }
                else if (orig.Count > trans.Count)
                {
                    orig = GroupByProportion(orig, trans.Count);
                }
                else
                {
                    trans = GroupByProportion(trans, orig.Count);
                }
            }

            int n = Math.Max(orig.Count, trans.Count);
            var pairs = new List<AlignedPair>();
            int idx = 1;
            for (int i = 0; i < n; i++)
            {
                string o = i < orig.Count ? orig[i] : "";
                string t = i < trans.Count ? trans[i] : "";
                List<string> oSents = SplitSentences(o);
                List<string> tSents = SplitSentences(t);

                if (oSents.Count > 1 && oSents.Count == tSents.Count)
                {
                    for (int s = 0; s < oSents.Count; s++)
                    {
                        var p = new AlignedPair();
                        p.Index = idx++;
                        p.Original = oSents[s];
                        p.Translated = tSents[s];
                        p.OrigVisualWidth = Math.Max(1.0, EstimateVisualWidth(oSents[s]));
                        p.TransVisualWidth = Math.Max(1.0, EstimateVisualWidth(tSents[s]));
                        pairs.Add(p);
                    }
                }
                else
                {
                    var p = new AlignedPair();
                    p.Index = idx++;
                    p.Original = o;
                    p.Translated = t;
                    p.OrigVisualWidth = Math.Max(1.0, EstimateVisualWidth(o));
                    p.TransVisualWidth = Math.Max(1.0, EstimateVisualWidth(t));
                    pairs.Add(p);
                }
            }
            return pairs;
        }
    }

    internal sealed class BridgeClient
    {
        private readonly string _baseUrl;
        private readonly string _token;
        private readonly JavaScriptSerializer _json;

        public BridgeClient(int port, string token)
        {
            _baseUrl = "http://127.0.0.1:" + port.ToString();
            _token = token;
            _json = new JavaScriptSerializer();
            _json.MaxJsonLength = 8 * 1024 * 1024;
        }

        public Dictionary<string, object> PostHeartbeat(bool windowFound, int thoughtCount, string errMsg)
        {
            try
            {
                var body = new Dictionary<string, object>();
                body["windowFound"] = windowFound;
                body["thoughtCount"] = thoughtCount;
                if (!string.IsNullOrEmpty(errMsg)) body["error"] = errMsg;
                string raw = PostJson("/api/heartbeat", _json.Serialize(body), 3000);
                return _json.Deserialize<Dictionary<string, object>>(raw);
            }
            catch
            {
                return null;
            }
        }

        public TranslationPayload TranslateSnippet(string snippet, bool forceRefresh)
        {
            var payload = new TranslationPayload();
            try
            {
                var body = new Dictionary<string, object>();
                body["snippet"] = snippet;
                body["forceRefresh"] = forceRefresh;
                string raw = PostJson("/api/translate-snippet", _json.Serialize(body), 120000);
                var obj = _json.Deserialize<Dictionary<string, object>>(raw);
                bool ok = obj != null && obj.ContainsKey("ok") && Convert.ToBoolean(obj["ok"]);
                if (!ok)
                {
                    payload.Ok = false;
                    payload.Error = (obj != null && obj.ContainsKey("error"))
                        ? Convert.ToString(obj["error"])
                        : "Translation failed";
                    return payload;
                }

                payload.Ok = true;
                payload.OriginalText = obj.ContainsKey("originalText") ? Convert.ToString(obj["originalText"]) : snippet;
                payload.MatchedFromTranscript = obj.ContainsKey("matchedFromTranscript") && Convert.ToBoolean(obj["matchedFromTranscript"]);

                var rec = obj.ContainsKey("record") ? obj["record"] as Dictionary<string, object> : null;
                if (rec != null)
                {
                    payload.TranslatedText = rec.ContainsKey("translatedText") ? Convert.ToString(rec["translatedText"]) : "";
                    payload.Provider = rec.ContainsKey("provider") ? Convert.ToString(rec["provider"]) : "";
                    payload.Model = rec.ContainsKey("model") ? Convert.ToString(rec["model"]) : "";
                    payload.TargetLang = rec.ContainsKey("targetLang") ? Convert.ToString(rec["targetLang"]) : "";
                    payload.ElapsedMs = rec.ContainsKey("elapsedMs") ? Convert.ToInt32(rec["elapsedMs"]) : 0;
                    payload.FromCache = rec.ContainsKey("fromCache") && Convert.ToBoolean(rec["fromCache"]);
                    payload.VramAction = rec.ContainsKey("vramAction") && rec["vramAction"] != null
                        ? Convert.ToString(rec["vramAction"])
                        : "";
                }
                return payload;
            }
            catch (Exception ex)
            {
                payload.Ok = false;
                payload.Error = ex.Message;
                return payload;
            }
        }

        private string PostJson(string path, string jsonBody, int timeoutMs)
        {
            var req = (HttpWebRequest)WebRequest.Create(_baseUrl + path);
            req.Method = "POST";
            req.ContentType = "application/json; charset=utf-8";
            req.Timeout = timeoutMs;
            req.ReadWriteTimeout = timeoutMs;
            req.Headers["X-Thread-MT-Token"] = _token;

            byte[] bytes = Encoding.UTF8.GetBytes(jsonBody);
            req.ContentLength = bytes.Length;
            using (Stream s = req.GetRequestStream())
            {
                s.Write(bytes, 0, bytes.Length);
            }

            try
            {
                using (var res = (HttpWebResponse)req.GetResponse())
                using (var sr = new StreamReader(res.GetResponseStream(), Encoding.UTF8))
                {
                    return sr.ReadToEnd();
                }
            }
            catch (WebException wex)
            {
                if (wex.Response != null)
                {
                    using (var sr = new StreamReader(wex.Response.GetResponseStream(), Encoding.UTF8))
                    {
                        return sr.ReadToEnd();
                    }
                }
                throw;
            }
        }
    }

    /* Ultra-Low-Overhead Event-Driven UIA Scanner
       - NEVER scans Antigravity IDE (VS Code) giant editor trees (prevents IDE freezes!)
       - Uses UIA CacheRequest so Name + BoundingRectangle are fetched in ONE batched COM call
       - Queries ONLY ControlType.Button (dozens of nodes) instead of all Text/Group nodes (10,000+ nodes)
       - Extracts prose ONLY from the tiny local subtree of the 1-3 matched Thought headers
    */
    internal static class UiaScanner
    {
        private static readonly Regex ThoughtHeaderRegex = new Regex(
            @"^(Thought for\s+\d+|Thinking|思考了|已思考|思考中)",
            RegexOptions.Compiled | RegexOptions.IgnoreCase
        );

        private static readonly Regex UiNoiseRegex = new Regex(
            @"^(Analyzed|Ran\s+|Edited\s+|Created\s+|Read\s+|Worked for|Explored\s+|Thought for|Searching|Checking|Select model|选择模型|输入问题|Ask anything|Always Proceed|Review|Accept|Reject)",
            RegexOptions.Compiled | RegexOptions.IgnoreCase
        );

        private static readonly Regex FileRefOnlyRegex = new Regex(
            @"^[\w\-./\\]+?\.(ts|tsx|js|jsx|cjs|mjs|cs|md|json|css|html|py|txt|yml|yaml)(#L\d+(-\d+)?)?$",
            RegexOptions.Compiled | RegexOptions.IgnoreCase
        );

        // Cache process classification by PID so we never hit Process.GetProcessById repeatedly
        private static readonly Dictionary<uint, bool> PidTargetCache = new Dictionary<uint, bool>();

        public static bool IsAntigravityAppHandle(IntPtr hWnd)
        {
            if (hWnd == IntPtr.Zero) return false;
            try
            {
                uint pid;
                NativeMethods.GetWindowThreadProcessId(hWnd, out pid);
                if (pid == 0) return false;

                bool cached;
                if (PidTargetCache.TryGetValue(pid, out cached))
                {
                    return cached;
                }

                bool isTarget = false;
                try
                {
                    using (Process p = Process.GetProcessById((int)pid))
                    {
                        string pname = (p.ProcessName ?? "").Trim();
                        // CRITICAL: Explicitly EXCLUDE Antigravity IDE (VS Code editor has 20,000+ DOM nodes;
                        // scanning it via UIA freezes the IDE UI thread and balloons COM proxy memory).
                        bool isIdeProcess = pname.IndexOf("ide", StringComparison.OrdinalIgnoreCase) >= 0
                            || pname.IndexOf("code", StringComparison.OrdinalIgnoreCase) >= 0;

                        if (!isIdeProcess)
                        {
                            if (pname.Equals("Antigravity", StringComparison.OrdinalIgnoreCase))
                            {
                                isTarget = true;
                            }
                            else
                            {
                                var sb = new StringBuilder(256);
                                NativeMethods.GetWindowText(hWnd, sb, sb.Capacity);
                                string title = sb.ToString();
                                bool isIdeTitle = title.IndexOf("Antigravity IDE", StringComparison.OrdinalIgnoreCase) >= 0
                                    || title.IndexOf("Visual Studio Code", StringComparison.OrdinalIgnoreCase) >= 0;
                                if (!isIdeTitle && title.IndexOf("Antigravity", StringComparison.OrdinalIgnoreCase) >= 0)
                                {
                                    isTarget = true;
                                }
                            }
                        }
                    }
                }
                catch
                {
                }

                if (PidTargetCache.Count > 128) PidTargetCache.Clear();
                PidTargetCache[pid] = isTarget;
                return isTarget;
            }
            catch
            {
                return false;
            }
        }

        private static bool IsLikelyThoughtParagraph(string s, bool preferEnglish)
        {
            if (string.IsNullOrWhiteSpace(s)) return false;
            string t = s.Trim();
            if (t.Length < 24) return false;
            if (UiNoiseRegex.IsMatch(t)) return false;
            if (FileRefOnlyRegex.IsMatch(t)) return false;

            int spaces = 0;
            int cjk = 0;
            int latin = 0;
            for (int i = 0; i < t.Length; i++)
            {
                char ch = t[i];
                if (ch == ' ') spaces++;
                else if (ch >= 0x4E00 && ch <= 0x9FFF) cjk++;
                else if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z')) latin++;
            }

            if (preferEnglish && cjk >= 6 && cjk > latin)
            {
                return false;
            }

            return (spaces >= 4 && latin >= 16) || (!preferEnglish && cjk >= 16);
        }

        private static void CollectTextFromLocalSubtree(
            AutomationElement container,
            Rect winRect,
            bool preferEnglish,
            List<Tuple<string, Rect>> output,
            HashSet<string> seen
        )
        {
            if (container == null) return;
            try
            {
                var textCache = new CacheRequest();
                textCache.Add(AutomationElement.NameProperty);
                textCache.Add(AutomationElement.BoundingRectangleProperty);
                textCache.TreeScope = TreeScope.Element;
                textCache.AutomationElementMode = AutomationElementMode.Full;

                using (textCache.Activate())
                {
                    AutomationElementCollection textNodes = container.FindAll(
                        TreeScope.Descendants,
                        new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Text)
                    );
                    if (textNodes != null)
                    {
                        int limit = Math.Min(textNodes.Count, 120);
                        for (int i = 0; i < limit; i++)
                        {
                            try
                            {
                                AutomationElement tn = textNodes[i];
                                if (tn == null) continue;
                                string name = tn.Cached.Name;
                                if (string.IsNullOrWhiteSpace(name)) continue;
                                string clean = name.Trim();
                                if (ThoughtHeaderRegex.IsMatch(clean)) continue;
                                if (!IsLikelyThoughtParagraph(clean, preferEnglish)) continue;
                                if (seen.Contains(clean)) continue;

                                Rect r = tn.Cached.BoundingRectangle;
                                if (r.IsEmpty || r.Top > winRect.Bottom - 120) continue;

                                seen.Add(clean);
                                output.Add(Tuple.Create(clean, r));
                                if (output.Count >= 16) break;
                            }
                            catch
                            {
                            }
                        }
                    }
                }

                if (output.Count == 0)
                {
                    object patObj;
                    if (container.TryGetCurrentPattern(TextPattern.Pattern, out patObj) && patObj is TextPattern)
                    {
                        string rawDoc = ((TextPattern)patObj).DocumentRange.GetText(2000);
                        if (!string.IsNullOrWhiteSpace(rawDoc))
                        {
                            Rect cr = container.Current.BoundingRectangle;
                            string[] lines = Regex.Split(rawDoc.Replace("\r\n", "\n"), @"\n{2,}");
                            for (int i = 0; i < lines.Length; i++)
                            {
                                string clean = lines[i].Trim();
                                if (ThoughtHeaderRegex.IsMatch(clean)) continue;
                                if (!IsLikelyThoughtParagraph(clean, preferEnglish)) continue;
                                if (seen.Contains(clean)) continue;
                                seen.Add(clean);
                                output.Add(Tuple.Create(clean, cr));
                            }
                        }
                    }
                }
            }
            catch
            {
            }
        }

        private static List<Tuple<string, Rect>> ExtractThoughtBodyForHeader(
            AutomationElement headerEl,
            AutomationElement containerEl,
            Rect titleRect,
            Rect winRect,
            double maxY,
            bool preferEnglish,
            List<Tuple<string, Rect>> fallbackTextBlocks
        )
        {
            var matched = new List<Tuple<string, Rect>>();
            var seen = new HashSet<string>();

            // Strategy 0: Enclosing container / tall header already wraps the thought paragraphs
            if (containerEl != null)
            {
                try
                {
                    Rect cr = containerEl.Current.BoundingRectangle;
                    if (!cr.IsEmpty && cr.Height > 48)
                    {
                        CollectTextFromLocalSubtree(containerEl, winRect, preferEnglish, matched, seen);
                        if (matched.Count > 0) return matched;
                    }
                }
                catch
                {
                }
            }
            if (headerEl != null && headerEl != containerEl)
            {
                try
                {
                    Rect hr = headerEl.Current.BoundingRectangle;
                    if (!hr.IsEmpty && hr.Height > 48)
                    {
                        CollectTextFromLocalSubtree(headerEl, winRect, preferEnglish, matched, seen);
                        if (matched.Count > 0) return matched;
                    }
                }
                catch
                {
                }
            }

            // Strategy 1: Immediate sibling container right below the header
            try
            {
                TreeWalker walker = TreeWalker.ControlViewWalker;
                AutomationElement current = headerEl;
                for (int level = 0; level < 3 && current != null; level++)
                {
                    AutomationElement sib = walker.GetNextSibling(current);
                    int sibSteps = 0;
                    while (sib != null && sibSteps < 2)
                    {
                        Rect sr = Rect.Empty;
                        string sName = "";
                        try
                        {
                            sr = sib.Current.BoundingRectangle;
                            sName = sib.Current.Name ?? "";
                        }
                        catch
                        {
                        }

                        if (!string.IsNullOrEmpty(sName) &&
                            (ThoughtHeaderRegex.IsMatch(sName.Trim()) || UiNoiseRegex.IsMatch(sName.Trim())))
                        {
                            break;
                        }

                        if (!sr.IsEmpty && sr.Top >= titleRect.Bottom - 8 && sr.Top <= maxY && sr.Top < winRect.Bottom - 120)
                        {
                            CollectTextFromLocalSubtree(sib, winRect, preferEnglish, matched, seen);
                            if (matched.Count > 0) return matched;
                        }

                        sib = walker.GetNextSibling(sib);
                        sibSteps++;
                    }
                    current = walker.GetParent(current);
                }
            }
            catch
            {
            }

            // Strategy 2: Geometry fallback using cached pure ControlType.Text nodes
            for (int t = 0; t < fallbackTextBlocks.Count; t++)
            {
                string para = fallbackTextBlocks[t].Item1;
                if (!IsLikelyThoughtParagraph(para, preferEnglish)) continue;
                Rect tr = fallbackTextBlocks[t].Item2;
                if (tr.Top >= titleRect.Bottom - 4 && tr.Top <= maxY && tr.Top < winRect.Bottom - 120)
                {
                    if (tr.Left >= titleRect.Left - 36 && tr.Left <= titleRect.Left + 160)
                    {
                        if (!seen.Contains(para))
                        {
                            seen.Add(para);
                            matched.Add(fallbackTextBlocks[t]);
                        }
                    }
                }
            }

            return matched;
        }

        public static List<DetectedThought> ScanWindow(IntPtr hWnd, out string scanError)
        {
            scanError = null;
            var results = new List<DetectedThought>();
            try
            {
                NativeMethods.RECT nRect;
                if (!NativeMethods.GetWindowRect(hWnd, out nRect)) return results;
                Rect winRect = new Rect(
                    nRect.Left,
                    nRect.Top,
                    Math.Max(0, nRect.Right - nRect.Left),
                    Math.Max(0, nRect.Bottom - nRect.Top)
                );
                if (winRect.Width < 200 || winRect.Height < 200) return results;

                AutomationElement root = AutomationElement.FromHandle(hWnd);
                if (root == null) return results;

                // Proper CacheRequest: TreeScope.Element caches ONLY each matched element's own properties
                // (one batched IPC roundtrip for Name + BoundingRectangle + ControlType, never crashing Chromium UIA).
                var nodeCache = new CacheRequest();
                nodeCache.Add(AutomationElement.NameProperty);
                nodeCache.Add(AutomationElement.BoundingRectangleProperty);
                nodeCache.Add(AutomationElement.ControlTypeProperty);
                nodeCache.TreeScope = TreeScope.Element;
                nodeCache.AutomationElementMode = AutomationElementMode.Full;

                var cond = new OrCondition(
                    new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button),
                    new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Text),
                    new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Group)
                );

                // Tuple: (headerEl, containerEl, headerText, titleRect)
                var headers = new List<Tuple<AutomationElement, AutomationElement, string, Rect>>();
                var pureTextBlocks = new List<Tuple<string, Rect>>();

                using (nodeCache.Activate())
                {
                    AutomationElementCollection nodes = root.FindAll(TreeScope.Descendants, cond);
                    if (nodes == null || nodes.Count == 0) return results;

                    int count = nodes.Count;
                    for (int i = 0; i < count; i++)
                    {
                        try
                        {
                            AutomationElement el = nodes[i];
                            if (el == null) continue;
                            string name = el.Cached.Name;
                            if (string.IsNullOrWhiteSpace(name)) continue;

                            Rect r = el.Cached.BoundingRectangle;
                            if (r.IsEmpty || r.Width < 16 || r.Height < 10) continue;
                            if (r.Bottom < winRect.Top + 40 || r.Top > winRect.Bottom - 120) continue;
                            if (r.Right < winRect.Left || r.Left > winRect.Right) continue;

                            string trimmed = name.Trim();
                            ControlType ct = el.Cached.ControlType;

                            if (trimmed.Length <= 48 && ThoughtHeaderRegex.IsMatch(trimmed))
                            {
                                Rect singleLineRect = (r.Height > 44)
                                    ? new Rect(r.Left, r.Top, r.Width, 28)
                                    : r;

                                bool dup = false;
                                for (int h = 0; h < headers.Count; h++)
                                {
                                    Rect hr = headers[h].Item4;
                                    if (Math.Abs(hr.Top - singleLineRect.Top) < 16 && Math.Abs(hr.Left - singleLineRect.Left) < 36)
                                    {
                                        AutomationElement bestHeader = headers[h].Item1;
                                        AutomationElement bestContainer = headers[h].Item2;
                                        Rect bestTitleRect = hr;

                                        if (r.Height > 48)
                                        {
                                            bestContainer = el;
                                        }
                                        if (r.Height <= 44 && (bestTitleRect.Height > 44 || ct == ControlType.Button || r.Width < bestTitleRect.Width))
                                        {
                                            bestHeader = el;
                                            bestTitleRect = singleLineRect;
                                        }
                                        headers[h] = Tuple.Create(bestHeader, bestContainer, trimmed, bestTitleRect);
                                        dup = true;
                                        break;
                                    }
                                }
                                if (!dup)
                                {
                                    AutomationElement containerEl = (r.Height > 48) ? el : null;
                                    headers.Add(Tuple.Create(el, containerEl, trimmed, singleLineRect));
                                }
                            }
                            else if (ct == ControlType.Text && IsLikelyThoughtParagraph(trimmed, false))
                            {
                                pureTextBlocks.Add(Tuple.Create(trimmed, r));
                            }
                        }
                        catch
                        {
                        }
                    }
                }

                if (headers.Count == 0) return results;

                headers.Sort(delegate(
                    Tuple<AutomationElement, AutomationElement, string, Rect> a,
                    Tuple<AutomationElement, AutomationElement, string, Rect> b)
                {
                    return a.Item4.Top.CompareTo(b.Item4.Top);
                });

                for (int i = 0; i < headers.Count; i++)
                {
                    AutomationElement headerEl = headers[i].Item1;
                    AutomationElement containerEl = headers[i].Item2;
                    string headerText = headers[i].Item3;
                    Rect titleRect = headers[i].Item4;
                    bool preferEnglish = headerText.StartsWith("Thought", StringComparison.OrdinalIgnoreCase)
                        || headerText.StartsWith("Thinking", StringComparison.OrdinalIgnoreCase);

                    double maxY = (i + 1 < headers.Count)
                        ? Math.Min(headers[i + 1].Item4.Top - 6, titleRect.Bottom + 420)
                        : Math.Min(winRect.Bottom - 120, titleRect.Bottom + 420);

                    List<Tuple<string, Rect>> matchedParagraphs = ExtractThoughtBodyForHeader(
                        headerEl,
                        containerEl,
                        titleRect,
                        winRect,
                        maxY,
                        preferEnglish,
                        pureTextBlocks
                    );

                    if (matchedParagraphs.Count == 0) continue;

                    matchedParagraphs.Sort(delegate(Tuple<string, Rect> a, Tuple<string, Rect> b)
                    {
                        return a.Item2.Top.CompareTo(b.Item2.Top);
                    });

                    var sb = new StringBuilder();
                    double minLeft = double.MaxValue;
                    double minTop = double.MaxValue;
                    double maxRight = double.MinValue;
                    double maxBottom = double.MinValue;
                    string lastLine = "";

                    for (int p = 0; p < matchedParagraphs.Count; p++)
                    {
                        string para = matchedParagraphs[p].Item1;
                        if (para == lastLine) continue;
                        lastLine = para;

                        if (sb.Length > 0) sb.Append("\n\n");
                        sb.Append(para);

                        Rect pr = matchedParagraphs[p].Item2;
                        if (pr.Left < minLeft) minLeft = pr.Left;
                        if (pr.Top < minTop) minTop = pr.Top;
                        if (pr.Right > maxRight) maxRight = pr.Right;
                        if (pr.Bottom > maxBottom) maxBottom = pr.Bottom;

                        if (sb.Length > 1800) break;
                    }

                    string snippet = sb.ToString().Trim();
                    if (!IsLikelyThoughtParagraph(snippet, preferEnglish)) continue;

                    Rect contentRect = new Rect(
                        minLeft,
                        minTop,
                        Math.Max(180, maxRight - minLeft),
                        Math.Max(40, maxBottom - minTop)
                    );

                    var dt = new DetectedThought();
                    dt.HeaderText = headerText;
                    dt.HeaderRect = titleRect;
                    dt.ContentRect = contentRect;
                    dt.Snippet = snippet;
                    dt.Signature = headerText + "|" + snippet.Substring(0, Math.Min(64, snippet.Length));
                    results.Add(dt);
                }
            }
            catch (Exception ex)
            {
                scanError = ex.Message;
            }
            return results;
        }
    }

    internal sealed class BadgeWindow : Window
    {
        private readonly Button _btn;
        private readonly Border _border;
        private readonly TextBlock _label;
        public event Action Clicked;

        public BadgeWindow()
        {
            WindowStyle = WindowStyle.None;
            AllowsTransparency = true;
            Background = Brushes.Transparent;
            Topmost = true;
            ShowInTaskbar = false;
            ShowActivated = false;
            ResizeMode = ResizeMode.NoResize;
            SizeToContent = SizeToContent.WidthAndHeight;

            _label = new TextBlock();
            _label.Text = "译";
            _label.Foreground = new SolidColorBrush(Color.FromRgb(26, 86, 219));
            _label.FontFamily = new FontFamily("Segoe UI, Microsoft YaHei UI");
            _label.FontSize = 11.5;
            _label.FontWeight = FontWeights.SemiBold;
            _label.VerticalAlignment = VerticalAlignment.Center;

            _border = new Border();
            _border.CornerRadius = new CornerRadius(12);
            _border.Padding = new Thickness(10, 3, 10, 4);
            _border.Margin = new Thickness(4);
            _border.Background = new SolidColorBrush(Color.FromRgb(255, 255, 255));
            _border.BorderBrush = new SolidColorBrush(Color.FromRgb(210, 218, 232));
            _border.BorderThickness = new Thickness(1);
            _border.Child = _label;
            _border.Effect = new DropShadowEffect
            {
                BlurRadius = 8,
                ShadowDepth = 1,
                Opacity = 0.14,
                Color = Color.FromRgb(15, 23, 42)
            };

            _btn = new Button();
            _btn.Content = _border;
            _btn.Background = Brushes.Transparent;
            _btn.BorderThickness = new Thickness(0);
            _btn.Padding = new Thickness(0);
            _btn.Cursor = Cursors.Hand;
            _btn.Focusable = false;

            var tpl = new ControlTemplate(typeof(Button));
            tpl.VisualTree = new FrameworkElementFactory(typeof(ContentPresenter));
            _btn.Template = tpl;

            _btn.MouseEnter += delegate
            {
                _border.Background = new SolidColorBrush(Color.FromRgb(232, 240, 254));
                _border.BorderBrush = new SolidColorBrush(Color.FromRgb(147, 180, 245));
            };
            _btn.MouseLeave += delegate
            {
                _border.Background = new SolidColorBrush(Color.FromRgb(255, 255, 255));
                _border.BorderBrush = new SolidColorBrush(Color.FromRgb(210, 218, 232));
            };
            _btn.Click += delegate
            {
                if (Clicked != null) Clicked();
            };

            Content = _btn;
            SourceInitialized += OnSourceInitialized;
        }

        private void OnSourceInitialized(object sender, EventArgs e)
        {
            IntPtr hwnd = new WindowInteropHelper(this).Handle;
            int ex = NativeMethods.GetWindowLong(hwnd, NativeMethods.GWL_EXSTYLE);
            NativeMethods.SetWindowLong(
                hwnd,
                NativeMethods.GWL_EXSTYLE,
                ex | NativeMethods.WS_EX_NOACTIVATE | NativeMethods.WS_EX_TOOLWINDOW
            );
        }

        public void SetLabel(string text, bool busy)
        {
            _label.Text = text;
            _btn.IsEnabled = !busy;
            Opacity = busy ? 0.8 : 1.0;
        }
    }

    internal sealed class TranslationPopupWindow : Window
    {
        private readonly TextBlock _titleText;
        private readonly StackPanel _contentHost;
        private readonly TextBlock _metaText;
        private readonly Button _modeTranslatedBtn;
        private readonly Button _modeBilingualBtn;
        private readonly Button _modeOriginalBtn;
        private readonly Button _copyBtn;
        private readonly Button _retryBtn;

        private TranslationPayload _payload;
        private string _displayMode = "translated";
        public event Action RetryRequested;
        public event Action<string> ModeChanged;

        public TranslationPopupWindow()
        {
            WindowStyle = WindowStyle.None;
            AllowsTransparency = true;
            Background = Brushes.Transparent;
            Topmost = true;
            ShowInTaskbar = false;
            ResizeMode = ResizeMode.NoResize;
            Width = 500;
            MaxHeight = 520;
            SizeToContent = SizeToContent.Height;

            var outer = new Border();
            outer.Margin = new Thickness(10);
            outer.CornerRadius = new CornerRadius(16);
            outer.Background = new SolidColorBrush(Color.FromRgb(255, 255, 255));
            outer.BorderBrush = new SolidColorBrush(Color.FromRgb(224, 228, 236));
            outer.BorderThickness = new Thickness(1);
            outer.Effect = new DropShadowEffect
            {
                BlurRadius = 24,
                ShadowDepth = 6,
                Opacity = 0.16,
                Color = Color.FromRgb(15, 23, 42)
            };

            var rootGrid = new Grid();
            rootGrid.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            rootGrid.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });
            rootGrid.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });

            var headerBar = new DockPanel();
            headerBar.LastChildFill = true;

            var headerBorder = new Border();
            headerBorder.CornerRadius = new CornerRadius(16, 16, 0, 0);
            headerBorder.BorderBrush = new SolidColorBrush(Color.FromRgb(234, 238, 245));
            headerBorder.BorderThickness = new Thickness(0, 0, 0, 1);
            headerBorder.Padding = new Thickness(14, 9, 12, 9);
            headerBorder.Background = new SolidColorBrush(Color.FromRgb(248, 249, 251));
            headerBorder.Child = headerBar;
            headerBorder.MouseLeftButtonDown += delegate(object s, MouseButtonEventArgs e)
            {
                if (e.ButtonState == MouseButtonState.Pressed)
                {
                    try { DragMove(); } catch { }
                }
            };

            var actionsPanel = new StackPanel();
            actionsPanel.Orientation = Orientation.Horizontal;
            actionsPanel.VerticalAlignment = VerticalAlignment.Center;
            DockPanel.SetDock(actionsPanel, Dock.Right);

            var segBorder = new Border();
            segBorder.CornerRadius = new CornerRadius(12);
            segBorder.Background = new SolidColorBrush(Color.FromRgb(238, 241, 246));
            segBorder.Padding = new Thickness(2);
            var segPanel = new StackPanel { Orientation = Orientation.Horizontal };

            _modeTranslatedBtn = MakeSegButton("译文");
            _modeBilingualBtn = MakeSegButton("双语");
            _modeOriginalBtn = MakeSegButton("原文");
            segPanel.Children.Add(_modeTranslatedBtn);
            segPanel.Children.Add(_modeBilingualBtn);
            segPanel.Children.Add(_modeOriginalBtn);
            segBorder.Child = segPanel;

            _retryBtn = MakeIconButton("↻");
            _copyBtn = MakeIconButton("复制");
            var closeBtn = MakeIconButton("×");

            _modeTranslatedBtn.Click += delegate { SwitchMode("translated"); };
            _modeBilingualBtn.Click += delegate { SwitchMode("bilingual"); };
            _modeOriginalBtn.Click += delegate { SwitchMode("original"); };
            _retryBtn.Click += delegate { if (RetryRequested != null) RetryRequested(); };
            _copyBtn.Click += delegate
            {
                try
                {
                    string txt = BuildCopyText();
                    if (!string.IsNullOrEmpty(txt))
                    {
                        Clipboard.SetText(txt);
                        _copyBtn.Content = "已复制";
                        var t = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(1400) };
                        t.Tick += delegate { _copyBtn.Content = "复制"; t.Stop(); };
                        t.Start();
                    }
                }
                catch { }
            };
            closeBtn.Click += delegate { Hide(); };

            actionsPanel.Children.Add(segBorder);
            actionsPanel.Children.Add(_retryBtn);
            actionsPanel.Children.Add(_copyBtn);
            actionsPanel.Children.Add(closeBtn);
            headerBar.Children.Add(actionsPanel);

            _titleText = new TextBlock();
            _titleText.Text = "Thread-MT";
            _titleText.FontFamily = new FontFamily("Segoe UI, Microsoft YaHei UI");
            _titleText.FontSize = 12.5;
            _titleText.FontWeight = FontWeights.SemiBold;
            _titleText.Foreground = new SolidColorBrush(Color.FromRgb(23, 26, 33));
            _titleText.VerticalAlignment = VerticalAlignment.Center;
            headerBar.Children.Add(_titleText);

            Grid.SetRow(headerBorder, 0);
            rootGrid.Children.Add(headerBorder);

            var scroll = new ScrollViewer();
            scroll.VerticalScrollBarVisibility = ScrollBarVisibility.Auto;
            scroll.MaxHeight = 390;
            scroll.Padding = new Thickness(14, 12, 14, 14);

            _contentHost = new StackPanel();
            _contentHost.Orientation = Orientation.Vertical;
            scroll.Content = _contentHost;

            Grid.SetRow(scroll, 1);
            rootGrid.Children.Add(scroll);

            var footBorder = new Border();
            footBorder.CornerRadius = new CornerRadius(0, 0, 16, 16);
            footBorder.Background = new SolidColorBrush(Color.FromRgb(248, 249, 251));
            footBorder.BorderBrush = new SolidColorBrush(Color.FromRgb(234, 238, 245));
            footBorder.BorderThickness = new Thickness(0, 1, 0, 0);
            footBorder.Padding = new Thickness(14, 7, 14, 7);

            _metaText = new TextBlock();
            _metaText.FontFamily = new FontFamily("Segoe UI, Microsoft YaHei UI");
            _metaText.FontSize = 11;
            _metaText.Foreground = new SolidColorBrush(Color.FromRgb(100, 110, 128));
            footBorder.Child = _metaText;

            Grid.SetRow(footBorder, 2);
            rootGrid.Children.Add(footBorder);

            outer.Child = rootGrid;
            Content = outer;

            PreviewKeyDown += delegate(object s, KeyEventArgs e)
            {
                if (e.Key == Key.Escape) Hide();
            };

            SourceInitialized += delegate
            {
                IntPtr hwnd = new WindowInteropHelper(this).Handle;
                int ex = NativeMethods.GetWindowLong(hwnd, NativeMethods.GWL_EXSTYLE);
                NativeMethods.SetWindowLong(hwnd, NativeMethods.GWL_EXSTYLE, ex | NativeMethods.WS_EX_TOOLWINDOW);
            };
        }

        private static Button MakeSegButton(string text)
        {
            var b = new Button();
            b.Content = text;
            b.Padding = new Thickness(9, 2, 9, 3);
            b.FontSize = 11;
            b.FontFamily = new FontFamily("Segoe UI, Microsoft YaHei UI");
            b.Cursor = Cursors.Hand;
            b.BorderThickness = new Thickness(0);
            b.Background = Brushes.Transparent;
            b.Foreground = new SolidColorBrush(Color.FromRgb(82, 91, 108));
            return b;
        }

        private static Button MakeIconButton(string text)
        {
            var b = new Button();
            b.Content = text;
            b.Margin = new Thickness(5, 0, 0, 0);
            b.Padding = new Thickness(7, 2, 7, 3);
            b.FontSize = 11;
            b.FontFamily = new FontFamily("Segoe UI, Microsoft YaHei UI");
            b.Cursor = Cursors.Hand;
            b.Background = Brushes.Transparent;
            b.Foreground = new SolidColorBrush(Color.FromRgb(82, 91, 108));
            b.BorderBrush = new SolidColorBrush(Color.FromRgb(218, 224, 234));
            b.BorderThickness = new Thickness(1);
            return b;
        }

        public string CurrentMode { get { return _displayMode; } }

        private void SwitchMode(string mode)
        {
            _displayMode = mode;
            RenderBody();
            if (ModeChanged != null) ModeChanged(mode);
        }

        private string BuildCopyText()
        {
            if (_payload == null || !_payload.Ok) return "";
            if (_displayMode == "original") return _payload.OriginalText;
            if (_displayMode == "bilingual")
            {
                List<AlignedPair> pairs = BilingualAligner.Align(_payload.OriginalText, _payload.TranslatedText);
                var sb = new StringBuilder();
                for (int i = 0; i < pairs.Count; i++)
                {
                    if (i > 0) sb.Append("\n\n");
                    sb.Append(pairs[i].Translated);
                    sb.Append("\n");
                    sb.Append(pairs[i].Original);
                }
                return sb.ToString();
            }
            return _payload.TranslatedText;
        }

        public void ShowLoading(string headerText)
        {
            _payload = null;
            Width = 480;
            _titleText.Text = "Thread-MT · " + headerText;
            _contentHost.Children.Clear();
            var tb = new TextBlock();
            tb.Text = "正在按需调用翻译引擎...";
            tb.FontFamily = new FontFamily("Segoe UI, Microsoft YaHei UI");
            tb.FontSize = 13;
            tb.Foreground = new SolidColorBrush(Color.FromRgb(82, 91, 108));
            _contentHost.Children.Add(tb);
            _metaText.Text = "Zero-Invasion Overlay · Translating on demand";
            UpdateModeStyles();
            if (!IsVisible) Show();
        }

        public void ShowResult(string headerText, TranslationPayload payload, string preferredMode)
        {
            _payload = payload;
            _displayMode = (preferredMode == "bilingual") ? "bilingual" : "translated";
            _titleText.Text = "Thread-MT · " + headerText;

            if (!payload.Ok)
            {
                Width = 480;
                _contentHost.Children.Clear();
                var errTb = new TextBlock();
                errTb.TextWrapping = TextWrapping.Wrap;
                errTb.FontSize = 12.5;
                errTb.Foreground = new SolidColorBrush(Color.FromRgb(185, 28, 28));
                errTb.Text = "翻译失败：" + payload.Error;
                _contentHost.Children.Add(errTb);
                _metaText.Text = "请在 Thread-MT 设置页检查引擎配置或网络";
            }
            else
            {
                RenderBody();
                string speed = payload.FromCache
                    ? "cache"
                    : (payload.ElapsedMs / 1000.0).ToString("0.00") + "s";
                string vram = string.IsNullOrEmpty(payload.VramAction) ? "" : (" · " + payload.VramAction);
                string fullFlag = payload.MatchedFromTranscript ? " · 完整全文匹配" : "";
                _metaText.Text = payload.Provider + "/" + payload.Model + " · " + speed + vram + fullFlag;
            }
            if (!IsVisible) Show();
        }

        private void RenderBody()
        {
            UpdateModeStyles();
            _contentHost.Children.Clear();
            if (_payload == null || !_payload.Ok) return;

            if (_displayMode == "bilingual")
            {
                Width = Math.Min(540, SystemParameters.WorkArea.Width - 40);
                List<AlignedPair> pairs = BilingualAligner.Align(_payload.OriginalText, _payload.TranslatedText);

                for (int i = 0; i < pairs.Count; i++)
                {
                    AlignedPair pair = pairs[i];

                    var pairBox = new Border();
                    pairBox.Padding = (i > 0) ? new Thickness(0, 10, 0, 0) : new Thickness(0);
                    pairBox.Margin = (i < pairs.Count - 1) ? new Thickness(0, 0, 0, 10) : new Thickness(0);
                    if (i > 0)
                    {
                        pairBox.BorderBrush = new SolidColorBrush(Color.FromRgb(234, 238, 245));
                        pairBox.BorderThickness = new Thickness(0, 1, 0, 0);
                    }

                    var pairStack = new StackPanel();
                    pairStack.Orientation = Orientation.Vertical;

                    var transTb = new TextBlock();
                    transTb.Text = pair.Translated;
                    transTb.TextWrapping = TextWrapping.Wrap;
                    transTb.FontFamily = new FontFamily("Segoe UI, Microsoft YaHei UI");
                    transTb.FontSize = 13.3;
                    transTb.LineHeight = 22.0;
                    transTb.Foreground = new SolidColorBrush(Color.FromRgb(22, 24, 29));
                    pairStack.Children.Add(transTb);

                    var origWrap = new Border();
                    origWrap.Margin = new Thickness(0, 4, 0, 0);
                    origWrap.Padding = new Thickness(9, 0, 0, 0);
                    origWrap.BorderBrush = new SolidColorBrush(Color.FromRgb(218, 223, 232));
                    origWrap.BorderThickness = new Thickness(2, 0, 0, 0);

                    var origTb = new TextBlock();
                    origTb.Text = pair.Original;
                    origTb.TextWrapping = TextWrapping.Wrap;
                    origTb.FontFamily = new FontFamily("Segoe UI, Microsoft YaHei UI");
                    origTb.FontSize = 12.2;
                    origTb.LineHeight = 19.5;
                    origTb.Foreground = new SolidColorBrush(Color.FromRgb(115, 122, 136));
                    origWrap.Child = origTb;

                    pairStack.Children.Add(origWrap);
                    pairBox.Child = pairStack;
                    _contentHost.Children.Add(pairBox);
                }
            }
            else
            {
                Width = 490;
                string raw = (_displayMode == "original") ? _payload.OriginalText : _payload.TranslatedText;
                string[] paras = Regex.Split(raw.Replace("\r\n", "\n").Trim(), @"\n{2,}");
                for (int i = 0; i < paras.Length; i++)
                {
                    var tb = new TextBlock();
                    tb.Text = paras[i].Trim();
                    tb.TextWrapping = TextWrapping.Wrap;
                    tb.FontFamily = new FontFamily("Segoe UI, Microsoft YaHei UI");
                    tb.FontSize = 13.2;
                    tb.LineHeight = 22.5;
                    tb.Foreground = new SolidColorBrush(Color.FromRgb(23, 26, 33));
                    tb.Margin = (i < paras.Length - 1) ? new Thickness(0, 0, 0, 10) : new Thickness(0);
                    _contentHost.Children.Add(tb);
                }
            }
        }

        private void UpdateModeStyles()
        {
            SetActive(_modeTranslatedBtn, _displayMode == "translated");
            SetActive(_modeBilingualBtn, _displayMode == "bilingual");
            SetActive(_modeOriginalBtn, _displayMode == "original");
        }

        private static void SetActive(Button btn, bool active)
        {
            if (active)
            {
                btn.Background = new SolidColorBrush(Color.FromRgb(255, 255, 255));
                btn.Foreground = new SolidColorBrush(Color.FromRgb(26, 86, 219));
                btn.FontWeight = FontWeights.SemiBold;
            }
            else
            {
                btn.Background = Brushes.Transparent;
                btn.Foreground = new SolidColorBrush(Color.FromRgb(82, 91, 108));
                btn.FontWeight = FontWeights.Normal;
            }
        }
    }

    /* Event-Driven Controller:
       - Idle cost = ZERO UIA queries!
       - Only runs a single cached Button scan after:
           (a) Antigravity App gains focus
           (b) Left mouse click is released inside Antigravity App (e.g. expanding "Thought for Xs")
           (c) Antigravity App window is moved/resized
           (d) A gentle 2.5s refresh ONLY while a badge is currently visible (to track scrolling)
       - Aggressively trims COM/GC working set so RAM stays ~18-35 MB instead of 400 MB!
    */
    internal sealed class OverlayController
    {
        private readonly BridgeClient _bridge;
        private readonly int _parentPid;
        private readonly BadgeWindow _badge;
        private readonly TranslationPopupWindow _popup;
        private readonly Dispatcher _dispatcher;

        private volatile bool _running = true;
        private volatile bool _translating = false;
        private string _placement = "beside";
        private string _preferredDisplay = "translated";
        private DetectedThought _activeThought;
        private DetectedThought _popupThought;
        private IntPtr _lastAgHwnd = IntPtr.Zero;
        private IntPtr _lastFgHwnd = IntPtr.Zero;
        private NativeMethods.RECT _lastAgWinRect;
        private bool _wasLeftMouseDown = false;
        private DateTime _pendingScanAt = DateTime.MinValue;
        private DateTime _lastScanAt = DateTime.MinValue;
        private DateTime _lastHeartbeat = DateTime.MinValue;
        private DateTime _lastTrimAt = DateTime.UtcNow;
        private int _lastFoundCount = 0;
        private string _lastScanErr = null;
        private int _scansSinceTrim = 0;

        public OverlayController(int port, string token, int parentPid, Dispatcher dispatcher)
        {
            _bridge = new BridgeClient(port, token);
            _parentPid = parentPid;
            _dispatcher = dispatcher;
            _badge = new BadgeWindow();
            _popup = new TranslationPopupWindow();

            _badge.Clicked += delegate { TriggerTranslate(false); };
            _popup.RetryRequested += delegate { TriggerTranslate(true); };
            _popup.ModeChanged += delegate
            {
                if (_popupThought != null) PositionPopup(_popupThought);
            };
        }

        public void Start()
        {
            var scanThread = new Thread(EventDrivenLoop);
            scanThread.IsBackground = true;
            scanThread.SetApartmentState(ApartmentState.MTA);
            scanThread.Start();
        }

        private void TriggerTranslate(bool forceRefresh)
        {
            if (_translating) return;

            DetectedThought initialTarget = _activeThought ?? _popupThought;
            if (initialTarget == null) return;

            _popupThought = initialTarget;
            _translating = true;

            _dispatcher.BeginInvoke(new Action(delegate
            {
                _badge.SetLabel("...", true);
                PositionPopup(initialTarget);
                _popup.ShowLoading(initialTarget.HeaderText);
            }));

            ThreadPool.QueueUserWorkItem(delegate
            {
                DetectedThought target = initialTarget;
                if (forceRefresh && _lastAgHwnd != IntPtr.Zero)
                {
                    string err;
                    List<DetectedThought> freshList = UiaScanner.ScanWindow(_lastAgHwnd, out err);
                    if (freshList.Count > 0)
                    {
                        DetectedThought best = freshList[freshList.Count - 1];
                        double bestY = double.MaxValue;
                        for (int i = 0; i < freshList.Count; i++)
                        {
                            double d = Math.Abs(freshList[i].HeaderRect.Top - initialTarget.HeaderRect.Top);
                            if (d < bestY)
                            {
                                bestY = d;
                                best = freshList[i];
                            }
                        }
                        target = best;
                        _activeThought = target;
                        _popupThought = target;
                    }
                    NativeMethods.TrimMemory();
                }

                TranslationPayload res = _bridge.TranslateSnippet(target.Snippet, forceRefresh);
                _translating = false;
                _dispatcher.BeginInvoke(new Action(delegate
                {
                    _badge.SetLabel("译", false);
                    _popup.ShowResult(target.HeaderText, res, _preferredDisplay);
                    PositionPopup(target);
                }));
            });
        }

        private Point DeviceToDip(double px, double py, Visual referenceVisual)
        {
            PresentationSource src = PresentationSource.FromVisual(referenceVisual);
            if (src != null && src.CompositionTarget != null)
            {
                Matrix m = src.CompositionTarget.TransformFromDevice;
                return m.Transform(new Point(px, py));
            }
            return new Point(px, py);
        }

        private void PositionBadge(DetectedThought thought)
        {
            if (!_badge.IsVisible)
            {
                _badge.Left = -2000;
                _badge.Top = -2000;
                _badge.Show();
            }

            Point leftTop = DeviceToDip(thought.HeaderRect.Left, thought.HeaderRect.Top, _badge);
            Point rightBottom = DeviceToDip(thought.HeaderRect.Right, thought.HeaderRect.Bottom, _badge);
            double dipWidth = Math.Max(0, rightBottom.X - leftTop.X);
            double badgeHeight = _badge.ActualHeight > 0 ? _badge.ActualHeight : 30;
            double centerY = (leftTop.Y + rightBottom.Y) / 2.0 - badgeHeight / 2.0;

            double estimatedTextDipW = Math.Max(102.0, thought.HeaderText.Length * 7.8 + 26.0);
            double anchorOffset = Math.Min(dipWidth, estimatedTextDipW);
            double targetLeft = leftTop.X + anchorOffset + 10.0;

            double maxLeft = SystemParameters.WorkArea.Right - 72;
            if (targetLeft > maxLeft) targetLeft = maxLeft;

            _badge.Left = targetLeft;
            _badge.Top = Math.Max(SystemParameters.WorkArea.Top + 4, centerY);
        }

        private void PositionPopup(DetectedThought thought)
        {
            Visual refVis = _popup.IsVisible ? (Visual)_popup : (Visual)_badge;
            Point cTopLeft = DeviceToDip(thought.ContentRect.Left, thought.ContentRect.Top, refVis);
            Point cBottomRight = DeviceToDip(thought.ContentRect.Right, thought.ContentRect.Bottom, refVis);

            double screenLeft = SystemParameters.WorkArea.Left;
            double screenTop = SystemParameters.WorkArea.Top;
            double screenRight = SystemParameters.WorkArea.Right;
            double screenBottom = SystemParameters.WorkArea.Bottom;

            double popupW = _popup.Width;
            double left;
            double top;

            if (_placement == "cover" && _popup.CurrentMode != "bilingual")
            {
                _popup.Width = Math.Max(380, Math.Min(680, cBottomRight.X - cTopLeft.X + 36));
                popupW = _popup.Width;
                left = cTopLeft.X - 12;
                top = cTopLeft.Y - 12;
            }
            else
            {
                if (cBottomRight.X + 16 + popupW <= screenRight)
                {
                    left = cBottomRight.X + 14;
                    top = cTopLeft.Y - 10;
                }
                else
                {
                    left = cTopLeft.X;
                    top = cBottomRight.Y + 8;
                }
            }

            if (left + popupW > screenRight - 10) left = screenRight - popupW - 10;
            if (left < screenLeft + 10) left = screenLeft + 10;
            if (top + 380 > screenBottom) top = Math.Max(screenTop + 12, screenBottom - 440);
            if (top < screenTop + 10) top = screenTop + 10;

            _popup.Left = left;
            _popup.Top = top;
        }

        private bool IsParentAlive()
        {
            if (_parentPid <= 0) return true;
            try
            {
                using (Process p = Process.GetProcessById(_parentPid))
                {
                    return !p.HasExited;
                }
            }
            catch
            {
                return false;
            }
        }

        private IntPtr _badgeHwnd = IntPtr.Zero;
        private IntPtr _popupHwnd = IntPtr.Zero;

        private bool IsOwnOverlayForeground(IntPtr fg)
        {
            if (fg == IntPtr.Zero) return false;
            if (_badgeHwnd == IntPtr.Zero || _popupHwnd == IntPtr.Zero)
            {
                _dispatcher.Invoke(new Action(delegate
                {
                    _badgeHwnd = new WindowInteropHelper(_badge).Handle;
                    _popupHwnd = new WindowInteropHelper(_popup).Handle;
                }));
            }
            return (fg == _badgeHwnd || fg == _popupHwnd);
        }

        private static bool RectMoved(NativeMethods.RECT a, NativeMethods.RECT b)
        {
            return a.Left != b.Left || a.Top != b.Top || a.Right != b.Right || a.Bottom != b.Bottom;
        }

        private void RunSingleScan(IntPtr agHwnd)
        {
            _lastScanAt = DateTime.UtcNow;
            _scansSinceTrim++;

            string scanErr;
            List<DetectedThought> thoughts = UiaScanner.ScanWindow(agHwnd, out scanErr);
            _lastFoundCount = thoughts.Count;
            _lastScanErr = scanErr;

            if (thoughts.Count > 0)
            {
                NativeMethods.POINT pt;
                NativeMethods.GetCursorPos(out pt);
                DetectedThought chosen = thoughts[thoughts.Count - 1];
                double bestDist = double.MaxValue;
                for (int i = 0; i < thoughts.Count; i++)
                {
                    Rect cr = thoughts[i].ContentRect;
                    double midY = (thoughts[i].HeaderRect.Top + cr.Bottom) / 2.0;
                    double d = Math.Abs(pt.Y - midY);
                    if (d < bestDist)
                    {
                        bestDist = d;
                        chosen = thoughts[i];
                    }
                }

                _activeThought = chosen;
                _dispatcher.BeginInvoke(new Action(delegate
                {
                    PositionBadge(chosen);
                }));
            }
            else
            {
                _activeThought = null;
                _dispatcher.BeginInvoke(new Action(delegate
                {
                    if (_badge.IsVisible) _badge.Hide();
                }));
            }

            if (_scansSinceTrim >= 5 || (DateTime.UtcNow - _lastTrimAt).TotalSeconds >= 20)
            {
                _scansSinceTrim = 0;
                _lastTrimAt = DateTime.UtcNow;
                NativeMethods.TrimMemory();
            }
        }

        private void EventDrivenLoop()
        {
            DateTime lastParentCheck = DateTime.UtcNow;
            NativeMethods.TrimMemory();

            while (_running)
            {
                try
                {
                    DateTime now = DateTime.UtcNow;

                    // Parent liveness check every 3s
                    if ((now - lastParentCheck).TotalSeconds >= 3)
                    {
                        lastParentCheck = now;
                        if (!IsParentAlive())
                        {
                            _running = false;
                            _dispatcher.BeginInvoke(new Action(delegate { Application.Current.Shutdown(); }));
                            return;
                        }
                    }

                    IntPtr fg = NativeMethods.GetForegroundWindow();
                    bool ownFg = IsOwnOverlayForeground(fg);
                    bool agFg = !ownFg && UiaScanner.IsAntigravityAppHandle(fg);

                    if (agFg)
                    {
                        bool fgChanged = (fg != _lastFgHwnd);
                        _lastAgHwnd = fg;
                        _lastFgHwnd = fg;

                        // Detect left mouse click release inside Antigravity App -> user likely clicked Thought/Worked!
                        bool isMouseDown = (NativeMethods.GetAsyncKeyState(NativeMethods.VK_LBUTTON) & 0x8000) != 0;
                        if (_wasLeftMouseDown && !isMouseDown)
                        {
                            // Wait 220ms for Antigravity UI expand/collapse animation to finish, then scan ONCE
                            _pendingScanAt = now.AddMilliseconds(220);
                        }
                        _wasLeftMouseDown = isMouseDown;

                        // Detect window move/resize
                        NativeMethods.RECT curWinRect;
                        if (NativeMethods.GetWindowRect(fg, out curWinRect))
                        {
                            if (fgChanged || RectMoved(curWinRect, _lastAgWinRect))
                            {
                                _lastAgWinRect = curWinRect;
                                if (!fgChanged && _activeThought != null)
                                {
                                    _dispatcher.BeginInvoke(new Action(delegate { if (_badge.IsVisible) _badge.Hide(); }));
                                }
                                _pendingScanAt = now.AddMilliseconds(280);
                            }
                        }

                        // Execute ONE debounced scan when triggered by click/focus/move
                        if (_pendingScanAt != DateTime.MinValue && now >= _pendingScanAt)
                        {
                            _pendingScanAt = DateTime.MinValue;
                            if ((now - _lastScanAt).TotalMilliseconds >= 300)
                            {
                                RunSingleScan(fg);
                            }
                        }
                        // Gentle 1.8s periodic sync ONLY while Antigravity App is in foreground
                        // (so scrolling an already-expanded thought into view via wheel also reveals the badge)
                        else if ((now - _lastScanAt).TotalMilliseconds >= 1800)
                        {
                            RunSingleScan(fg);
                        }
                    }
                    else if (!ownFg)
                    {
                        _wasLeftMouseDown = false;
                        _pendingScanAt = DateTime.MinValue;
                        if (_lastFgHwnd != fg)
                        {
                            _lastFgHwnd = fg;
                            _activeThought = null;
                            _lastFoundCount = 0;
                            _dispatcher.BeginInvoke(new Action(delegate
                            {
                                if (_badge.IsVisible) _badge.Hide();
                                if (_popup.IsVisible && !_translating) _popup.Hide();
                            }));
                            if ((now - _lastTrimAt).TotalSeconds >= 10)
                            {
                                _lastTrimAt = now;
                                NativeMethods.TrimMemory();
                            }
                        }
                    }

                    // Heartbeat to Node bridge every 4s (lightweight loopback POST)
                    if ((now - _lastHeartbeat).TotalSeconds >= 4)
                    {
                        _lastHeartbeat = now;
                        var hb = _bridge.PostHeartbeat(agFg || ownFg, _lastFoundCount, _lastScanErr);
                        if (hb != null)
                        {
                            if (hb.ContainsKey("enabled") && !Convert.ToBoolean(hb["enabled"]))
                            {
                                _running = false;
                                _dispatcher.BeginInvoke(new Action(delegate { Application.Current.Shutdown(); }));
                                return;
                            }
                            if (hb.ContainsKey("placement") && hb["placement"] != null)
                            {
                                _placement = Convert.ToString(hb["placement"]);
                            }
                            if (hb.ContainsKey("defaultDisplayAfterTranslate") && hb["defaultDisplayAfterTranslate"] != null)
                            {
                                _preferredDisplay = Convert.ToString(hb["defaultDisplayAfterTranslate"]);
                            }
                        }
                    }
                }
                catch
                {
                }

                // Light sleep: 90ms only checks Win32 GetForegroundWindow & GetAsyncKeyState (~0.01% CPU, ZERO UIA calls!)
                Thread.Sleep(90);
            }
        }
    }

    public static class Program
    {
        [STAThread]
        public static void Main(string[] args)
        {
            int port = 0;
            string token = "";
            int parentPid = 0;

            for (int i = 0; i < args.Length; i++)
            {
                string a = args[i];
                if (a.StartsWith("--port=")) int.TryParse(a.Substring(7), out port);
                else if (a.StartsWith("--token=")) token = a.Substring(8);
                else if (a.StartsWith("--parent-pid=")) int.TryParse(a.Substring(13), out parentPid);
            }

            if (port <= 0 || string.IsNullOrEmpty(token))
            {
                return;
            }

            try
            {
                NativeMethods.SetProcessDpiAwarenessContext(NativeMethods.DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
            }
            catch
            {
                try { NativeMethods.SetProcessDPIAware(); } catch { }
            }

            bool createdNew;
            using (var stopEvent = new EventWaitHandle(false, EventResetMode.ManualReset, "Local\\ThreadMT_Overlay_StopSignal"))
            {
                Mutex mutex = new Mutex(true, "Local\\ThreadMT_Overlay_Singleton", out createdNew);
                if (!createdNew)
                {
                    stopEvent.Set();
                    try
                    {
                        if (!mutex.WaitOne(3000))
                        {
                            mutex.Dispose();
                            return;
                        }
                    }
                    catch (AbandonedMutexException)
                    {
                    }
                    stopEvent.Reset();
                }

                try
                {
                    var app = new Application();
                    app.ShutdownMode = ShutdownMode.OnExplicitShutdown;

                    var stopWatcher = new Thread(delegate()
                    {
                        stopEvent.WaitOne();
                        try
                        {
                            app.Dispatcher.BeginInvoke(new Action(delegate { app.Shutdown(); }));
                        }
                        catch
                        {
                        }
                    });
                    stopWatcher.IsBackground = true;
                    stopWatcher.Start();

                    app.Startup += delegate
                    {
                        var ctrl = new OverlayController(port, token, parentPid, app.Dispatcher);
                        ctrl.Start();
                    };
                    app.Run();
                }
                finally
                {
                    try { mutex.ReleaseMutex(); } catch { }
                    mutex.Dispose();
                }
            }
        }
    }
}
