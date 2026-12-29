// The parts of Windows' own libraries that the agent uses, made to be waited for from ordinary code.
// The usual .NET helpers for this need the Windows SDK, which a shop PC does not have.
using System;
using System.Diagnostics;
using System.IO;
using System.Threading;
using Windows.Foundation;
using Windows.Storage.Streams;

namespace Softech.PrintAgent
{
    internal static class WinRt
    {
        /// <summary>No single step takes this long on a sound file; one that does would hold the queue for good.</summary>
        private static readonly TimeSpan Patience = TimeSpan.FromMinutes(5);

        public static void Wait(IAsyncInfo work)
        {
            var clock = Stopwatch.StartNew();
            while (work.Status == AsyncStatus.Started)
            {
                if (clock.Elapsed > Patience)
                {
                    work.Cancel();
                    throw new TimeoutException("Windows did not finish reading the file.");
                }
                Thread.Sleep(5);
            }
            if (work.Status != AsyncStatus.Completed) throw work.ErrorCode;
        }

        public static T Result<T>(IAsyncOperation<T> work)
        {
            Wait((IAsyncInfo)work);
            return work.GetResults();
        }

        public static InMemoryRandomAccessStream Stream(byte[] bytes)
        {
            var stream = new InMemoryRandomAccessStream();
            var writer = new DataWriter(stream.GetOutputStreamAt(0));
            writer.WriteBytes(bytes);
            Result<uint>(writer.StoreAsync());
            stream.Seek(0);
            return stream;
        }

        public static MemoryStream Bytes(IRandomAccessStream stream)
        {
            var reader = new DataReader(stream.GetInputStreamAt(0));
            Result<uint>(reader.LoadAsync((uint)stream.Size));
            var bytes = new byte[stream.Size];
            reader.ReadBytes(bytes);
            return new MemoryStream(bytes);
        }
    }
}
