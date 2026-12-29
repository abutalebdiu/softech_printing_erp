// The calls to the shop's server (routes/agent.php). The PC always calls; the server never reaches into the shop.
using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Web.Script.Serialization;

namespace Softech.PrintAgent
{
    /// <summary>The server answered, and it was not yes. 401: it does not know this PC.</summary>
    public sealed class ServerRefused : Exception
    {
        public readonly int Status;

        public ServerRefused(int status) : base("server answered " + status)
        {
            Status = status;
        }
    }

    public sealed class Paired
    {
        public string token { get; set; }
        public string name { get; set; }
        public string shop { get; set; }
        public string branch { get; set; }
    }

    public sealed class Reply
    {
        public bool paused { get; set; }
        public Order order { get; set; }
        /// <summary>From "ping": the files this PC may still print.</summary>
        public List<long> jobs { get; set; }
    }

    public sealed class Order
    {
        public long id { get; set; }
        public int number { get; set; }
        public string customer { get; set; }
        /// <summary>More pages than this in the whole order wait for a person. 0 is no limit.</summary>
        public int pageLimit { get; set; }
        public List<Job> jobs { get; set; }
    }

    public sealed class Job
    {
        public long id { get; set; }
        public string name { get; set; }
        public string kind { get; set; }
        /// <summary>The server did not check it for viruses.</summary>
        public bool unscanned { get; set; }
        public bool colour { get; set; }
        public int copies { get; set; }
        public int sides { get; set; }
        public string paper { get; set; }
        public string range { get; set; }
    }

    public sealed class Server
    {
        /// <summary>No file the server takes is larger; more than this is not the file asked for.</summary>
        private const long LargestFile = 64L * 1024 * 1024;
        private readonly string root;
        private readonly string token;

        static Server()
        {
            ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
            ServicePointManager.Expect100Continue = false;
        }

        public Server(string address, string token)
        {
            root = Address(address);
            this.token = token;
        }

        /// <summary>
        /// The address as typed, made whole. It must be https, so that nobody on the way reads the token or the files;
        /// plain http is let through only to this PC or the shop's own network, for trying it out.
        /// </summary>
        public static string Address(string typed)
        {
            var text = (typed ?? "").Trim();
            if (text.IndexOf("://", StringComparison.Ordinal) < 0) text = "https://" + text;
            Uri uri;
            if (!Uri.TryCreate(text, UriKind.Absolute, out uri) || (uri.Scheme != "https" && uri.Scheme != "http") || uri.Host.Length == 0)
            {
                throw new ArgumentException("ঠিকানাটা ঠিক নয়।");
            }
            if (uri.Scheme == "http" && !Near(uri.Host)) throw new ArgumentException("ঠিকানা https দিয়ে শুরু হতে হবে।");
            return uri.GetLeftPart(UriPartial.Path).TrimEnd('/') + "/agent/" ;
        }

        private static bool Near(string host)
        {
            if (string.Equals(host, "localhost", StringComparison.OrdinalIgnoreCase)) return true;
            IPAddress ip;
            if (!IPAddress.TryParse(host, out ip) || ip.AddressFamily != AddressFamily.InterNetwork) return false;
            var part = ip.GetAddressBytes();
            return part[0] == 127 || part[0] == 10 || (part[0] == 192 && part[1] == 168) || (part[0] == 172 && part[1] >= 16 && part[1] <= 31);
        }

        public T Post<T>(string path, object body)
        {
            var request = Request(path, "POST");
            var bytes = Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(body ?? new Dictionary<string, object>()));
            request.ContentType = "application/json";
            using (var sent = request.GetRequestStream()) sent.Write(bytes, 0, bytes.Length);
            using (var response = Answer(request))
            using (var reader = new StreamReader(response.GetResponseStream(), Encoding.UTF8))
            {
                return new JavaScriptSerializer().Deserialize<T>(reader.ReadToEnd());
            }
        }

        public void Download(long job, string path)
        {
            var request = Request("jobs/" + job + "/file", "GET");
            using (var response = Answer(request))
            using (var from = response.GetResponseStream())
            using (var to = new FileStream(path, FileMode.CreateNew, FileAccess.Write))
            {
                var buffer = new byte[81920];
                long total = 0;
                int read;
                while ((read = from.Read(buffer, 0, buffer.Length)) > 0)
                {
                    total += read;
                    if (total > LargestFile) throw new IOException("the file is larger than any file the server takes");
                    to.Write(buffer, 0, read);
                }
                if (response.ContentLength >= 0 && total != response.ContentLength) throw new IOException("the download was cut short");
            }
        }

        private HttpWebRequest Request(string path, string method)
        {
            var request = (HttpWebRequest)WebRequest.Create(root + path);
            request.Method = method;
            request.Accept = "application/json";
            request.UserAgent = "SoftechPrintAgent";
            // The token goes to this server only, never on to wherever it might send us.
            request.AllowAutoRedirect = false;
            request.Timeout = 60000;
            request.ReadWriteTimeout = 120000;
            if (token != null) request.Headers[HttpRequestHeader.Authorization] = "Bearer " + token;
            return request;
        }

        private static HttpWebResponse Answer(HttpWebRequest request)
        {
            HttpWebResponse response;
            try
            {
                response = (HttpWebResponse)request.GetResponse();
            }
            catch (WebException error)
            {
                var refused = error.Response as HttpWebResponse;
                if (refused == null) throw;
                var status = (int)refused.StatusCode;
                refused.Close();
                throw new ServerRefused(status);
            }
            if (response.StatusCode != HttpStatusCode.OK)
            {
                var status = (int)response.StatusCode;
                response.Close();
                throw new ServerRefused(status);
            }
            return response;
        }
    }
}
