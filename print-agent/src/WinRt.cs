// The parts of Windows' own libraries that the agent uses, made to be waited for from ordinary code.
// The usual .NET helpers for this need the Windows SDK, which a shop PC does not have.
using System.IO;
using System.Threading;
using Windows.Foundation;
using Windows.Storage.Streams;

namespace Softech.PrintAgent
{
    internal static class WinRt
    {
        public static void Wait(IAsyncInfo work)
        {
            while (work.Status == AsyncStatus.Started) Thread.Sleep(5);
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
