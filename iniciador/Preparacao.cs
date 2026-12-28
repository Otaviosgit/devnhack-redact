// Primeira configuração portátil. O aplicativo só chama Instalar após clique
// explícito. As URLs, tamanhos e hashes vêm do código, nunca da rede ou da UI.
using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Threading;

namespace DevnHack
{
    internal sealed class Pacote
    {
        internal readonly string Nome, Hash;
        internal readonly Uri Url;
        internal readonly long Tamanho;
        internal Pacote(string nome, string url, long tamanho, string hash)
        {
            Nome = nome;
            Url = new Uri(url);
            Tamanho = tamanho;
            Hash = hash;
        }

        internal void Validar(Stream entrada)
        {
            entrada.Position = 0;
            using (SHA256 sha = SHA256.Create())
            {
                if (entrada.Length != Tamanho ||
                    !String.Equals(BitConverter.ToString(sha.ComputeHash(entrada)).Replace("-", ""), Hash, StringComparison.OrdinalIgnoreCase))
                    throw new InvalidDataException("O tamanho ou o SHA-256 divergiu. A configuração foi interrompida.");
            }
            entrada.Position = 0;
        }
    }

    internal sealed class Preparacao
    {
        internal const string Pasta = "clamav-1.5.5.win.x64";
        internal static readonly Pacote Node = new Pacote("Node.js 24.24.0",
            "https://nodejs.org/dist/v24.24.0/win-x64/node.exe", 91081032,
            "48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e");
        internal static readonly Pacote Licenca = new Pacote("Licença do Node.js",
            "https://raw.githubusercontent.com/nodejs/node/v24.24.0/LICENSE", 157609,
            "0d3371e921ea91519c5fb046f169eb2fb3ac3a9cee53d06a7e87604425dc491b");
        internal static readonly Pacote Motor = new Pacote("ClamAV 1.5.5",
            "https://github.com/Cisco-Talos/clamav/releases/download/clamav-1.5.5/clamav-1.5.5.win.x64.zip", 225800047,
            "90169f5e551010bfbd0208b50d9b2fa8988ef396cccbd46b0cc8cae03e22a4a4");
        private readonly string local, destinoNode, motores, destinoMotor, zip;
        internal readonly bool FaltaNode, FaltaMotor, ZipLocal;
        internal bool Pendente { get { return FaltaNode || FaltaMotor; } }
        internal bool PrecisaRede { get { return FaltaNode || (FaltaMotor && !ZipLocal); } }

        // Rejeita links de diretório, junções e destinos em conflito.
        private static void VerificarPasta(string caminho)
        {
            for (DirectoryInfo dir = new DirectoryInfo(caminho); dir != null; dir = dir.Parent)
            {
                if (File.Exists(dir.FullName) || (dir.Exists && (dir.Attributes & FileAttributes.ReparsePoint) != 0))
                    throw new IOException("Use uma pasta local sem atalhos ou redirecionamentos.");
            }
        }

        private static void Reservar(string caminho)
        {
            VerificarPasta(caminho);
            if (Directory.Exists(caminho) || File.Exists(caminho)) throw new IOException("Pasta já existente.");
        }

        private static FileStream Leitura(string arquivo)
        {
            if ((File.GetAttributes(arquivo) & FileAttributes.ReparsePoint) != 0) throw new IOException();
            return File.Open(arquivo, FileMode.Open, FileAccess.Read, FileShare.Read);
        }

        internal Preparacao(string raiz, string instalado)
        {
            local = Path.Combine(raiz, ".local");
            destinoNode = Path.Combine(local, "node");
            motores = Path.Combine(local, "motor");
            destinoMotor = Path.Combine(motores, Pasta);
            zip = Path.Combine(local, Pasta + ".zip");
            VerificarPasta(destinoNode);
            VerificarPasta(destinoMotor);

            if (File.Exists(Path.Combine(destinoNode, "node.exe")))
            {
                using (var s = Leitura(Path.Combine(destinoNode, "node.exe"))) Node.Validar(s);
                using (var s = Leitura(Path.Combine(destinoNode, "LICENSE"))) Licenca.Validar(s);
            }
            else
            {
                var versao = instalado == null ? null : FileVersionInfo.GetVersionInfo(instalado);
                FaltaNode = versao == null || versao.FileMajorPart < 24 ||
                    (versao.FileMajorPart == 24 && versao.FileMinorPart < 4);
                if (FaltaNode) Reservar(destinoNode);
            }
            FaltaMotor = !File.Exists(Path.Combine(destinoMotor, "clamscan.exe")) ||
                         !File.Exists(Path.Combine(destinoMotor, "freshclam.exe"));
            if (FaltaMotor) Reservar(destinoMotor);
            ZipLocal = File.Exists(zip);
        }

        internal static bool Destino(Pacote pacote, Uri url)
        {
            return url.Scheme == Uri.UriSchemeHttps && url.IsDefaultPort && url.UserInfo.Length == 0 &&
                (url.Host == pacote.Url.Host ||
                (pacote == Motor && (url.Host == "release-assets.githubusercontent.com" || url.Host == "objects.githubusercontent.com")));
        }

        private static void Copiar(Stream entrada, Stream saida, long limite, CancellationToken cancelar, Action<long> progresso)
        {
            byte[] bloco = new byte[131072];
            long total = 0;
            int lidos;
            while ((lidos = entrada.Read(bloco, 0, bloco.Length)) > 0)
            {
                cancelar.ThrowIfCancellationRequested();
                total += lidos;
                if (total > limite) throw new InvalidDataException("Tamanho inesperado.");
                saida.Write(bloco, 0, lidos);
                if (progresso != null && (total % 1048576 < lidos || total == limite)) progresso(total);
            }
            if (total != limite) throw new InvalidDataException("Arquivo incompleto.");
        }

        internal delegate void Obter(Pacote pacote, Stream saida, CancellationToken cancelar, Action<string> avisar);

        internal static void Baixar(Pacote pacote, Stream saida, CancellationToken cancelar, Action<string> avisar)
        {
            // Esta seleção afeta apenas o processo do iniciador.
            ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
            Uri url = pacote.Url;
            for (int salto = 0; salto < 4 && Destino(pacote, url); salto++)
            {
                cancelar.ThrowIfCancellationRequested();
                var pedido = (HttpWebRequest)WebRequest.Create(url);
                pedido.AllowAutoRedirect = false;
                pedido.Proxy = null;
                pedido.UseDefaultCredentials = false;
                pedido.Timeout = 30000;
                pedido.ReadWriteTimeout = 60000;
                pedido.UserAgent = "DevnHack-Redact";
                using (cancelar.Register(pedido.Abort))
                using (var resposta = (HttpWebResponse)pedido.GetResponse())
                {
                    int codigo = (int)resposta.StatusCode;
                    if (codigo == 301 || codigo == 302 || codigo == 303 || codigo == 307 || codigo == 308)
                    {
                        url = new Uri(url, resposta.Headers["Location"]);
                        continue;
                    }
                    if (codigo != 200 || (resposta.ContentLength >= 0 && resposta.ContentLength != pacote.Tamanho))
                        throw new InvalidDataException("Resposta inesperada.");
                    using (Stream dados = resposta.GetResponseStream())
                        Copiar(dados, saida, pacote.Tamanho, cancelar,
                            n => avisar(pacote.Nome + "  ·  " + (100 * n / pacote.Tamanho) + "%"));
                    return;
                }
            }
            throw new InvalidDataException("Destino recusado.");
        }

        internal static void Extrair(Stream arquivo, string destino, CancellationToken cancelar)
        {
            string baseLocal = Path.GetFullPath(destino) + Path.DirectorySeparatorChar;
            using (var zip = new ZipArchive(arquivo, ZipArchiveMode.Read, true))
            {
                long restante = 939127778;
                if (zip.Entries.Count > 256) throw new InvalidDataException();
                foreach (ZipArchiveEntry item in zip.Entries)
                {
                    cancelar.ThrowIfCancellationRequested();
                    string nome = item.FullName;
                    if (!nome.StartsWith(Pasta + "/", StringComparison.Ordinal) ||
                        !Regex.IsMatch(nome, @"\A[a-zA-Z0-9._/-]+\z") || nome.Contains("..") ||
                        item.Length > restante) throw new InvalidDataException();
                    string alvo = Path.GetFullPath(Path.Combine(destino, nome));
                    if (!alvo.StartsWith(baseLocal, StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException();
                    restante -= item.Length;
                    if (nome.EndsWith("/")) continue;
                    Directory.CreateDirectory(Path.GetDirectoryName(alvo));
                    using (Stream s = item.Open())
                    using (var f = File.Open(alvo, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                        Copiar(s, f, item.Length, cancelar, null);
                }
            }
            foreach (string parte in new[] { "clamscan.exe", "freshclam.exe", "COPYING.txt", @"certs\clamav.crt" })
                if (!File.Exists(Path.Combine(destino, Pasta, parte))) throw new InvalidDataException();
        }

        private static void Receber(Pacote pacote, string caminho, Obter obter, CancellationToken cancelar, Action<string> avisar)
        {
            cancelar.ThrowIfCancellationRequested();
            avisar("Obtendo " + pacote.Nome + "…");
            using (var f = File.Open(caminho, FileMode.CreateNew, FileAccess.ReadWrite, FileShare.None))
            {
                obter(pacote, f, cancelar, avisar);
                cancelar.ThrowIfCancellationRequested();
                avisar("Verificando " + pacote.Nome + "…");
                pacote.Validar(f);
            }
        }

        internal void Instalar(Obter obter, CancellationToken cancelar, Action<string> avisar)
        {
            if (!Pendente) return;
            cancelar.ThrowIfCancellationRequested();
            if (FaltaMotor) Reservar(destinoMotor);
            if (FaltaNode) Reservar(destinoNode);
            string trabalho = Path.Combine(local, "redact-config-" + Guid.NewGuid().ToString("N"));
            Reservar(trabalho);
            Directory.CreateDirectory(trabalho);
            try
            {
                string node = Path.Combine(trabalho, "node");
                if (FaltaNode)
                {
                    Directory.CreateDirectory(node);
                    Receber(Node, Path.Combine(node, "node.exe"), obter, cancelar, avisar);
                    Receber(Licenca, Path.Combine(node, "LICENSE"), obter, cancelar, avisar);
                }
                if (FaltaMotor)
                {
                    string arquivo = ZipLocal ? zip : Path.Combine(trabalho, Pasta + ".zip");
                    if (!ZipLocal) Receber(Motor, arquivo, obter, cancelar, avisar);
                    cancelar.ThrowIfCancellationRequested();
                    avisar("Conferindo e extraindo o ClamAV…");
                    using (var entrada = Leitura(arquivo))
                    {
                        Motor.Validar(entrada);
                        Extrair(entrada, trabalho, cancelar);
                    }
                }
                cancelar.ThrowIfCancellationRequested();
                // Publicação de diretórios inteiros sem mesclar ou sobrescrever.
                if (FaltaMotor)
                {
                    Reservar(destinoMotor);
                    Directory.CreateDirectory(motores);
                    Directory.Move(Path.Combine(trabalho, Pasta), destinoMotor);
                }
                if (FaltaNode)
                {
                    Reservar(destinoNode);
                    Directory.Move(node, destinoNode);
                }
            }
            finally
            {
                VerificarPasta(trabalho);
                if (Directory.GetParent(Path.GetFullPath(trabalho)).FullName == Path.GetFullPath(local))
                    Directory.Delete(trabalho, true);
            }
        }
    }
}
