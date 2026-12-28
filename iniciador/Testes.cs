// Sem janelas. Apenas --integracao e --pacote usam o servidor real em loopback.
using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Threading;

namespace DevnHack
{
    internal static class Testes
    {
        private static void Confirmar(bool valor)
        {
            if (!valor) throw new Exception("Ensaio de configuração divergente.");
        }

        private static void Recusar<T>(Action acao) where T : Exception
        {
            try { acao(); }
            catch (T) { return; }
            throw new Exception("A configuração aceitou uma entrada incompatível.");
        }

        private static MemoryStream Zip(bool invalido)
        {
            var dados = new MemoryStream();
            using (var zip = new ZipArchive(dados, ZipArchiveMode.Create, true))
            {
                foreach (var nome in new[] { "clamscan.exe", "freshclam.exe", "certs/clamav.crt",
                    "COPYING.txt", invalido ? "../externo" : "COPYING/licenca.txt" })
                {
                    var item = zip.CreateEntry(Preparacao.Pasta + "/" + nome);
                    using (var s = item.Open()) s.WriteByte(65);
                }
            }
            dados.Position = 0;
            return dados;
        }

        private static void Configuracao(string raiz, string node)
        {
            var licenca = new Pacote("Teste", "https://example.test/", 3,
                "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
            licenca.Validar(new MemoryStream(new byte[] { 97, 98, 99 }));
            Recusar<InvalidDataException>(() => licenca.Validar(new MemoryStream(new byte[] { 97, 98, 100 })));
            Confirmar(Preparacao.Destino(Preparacao.Motor, new Uri("https://release-assets.githubusercontent.com/teste")));
            foreach (string rejeitado in new[] { "http://github.com/", "https://github.com:4000/",
                "https://github.com.example.test/", "https://isca@github.com/" })
                Confirmar(!Preparacao.Destino(Preparacao.Motor, new Uri(rejeitado)));

            var plano = new Preparacao(raiz, null);
            Confirmar(plano.FaltaMotor && plano.FaltaNode && plano.PrecisaRede);
            string local = Path.Combine(raiz, ".local");
            using (var controle = new CancellationTokenSource())
            {
                Recusar<OperationCanceledException>(() => plano.Instalar(delegate { controle.Cancel(); },
                    controle.Token, delegate {}));
                Confirmar(Directory.GetFileSystemEntries(local).Length == 0);
            }
            Recusar<InvalidDataException>(() => plano.Instalar(delegate {}, CancellationToken.None, delegate {}));
            Confirmar(Directory.GetFileSystemEntries(local).Length == 0);
            string arquivo = Path.Combine(local, Preparacao.Pasta + ".zip");
            File.WriteAllText(arquivo, "ficticio");
            var offline = new Preparacao(raiz, node);
            Confirmar(offline.FaltaMotor && !offline.PrecisaRede);
            Recusar<InvalidDataException>(() => offline.Instalar(delegate { throw new Exception("Rede indevida."); },
                CancellationToken.None, delegate {}));
            Confirmar(File.ReadAllText(arquivo) == "ficticio");
            var destino = Path.Combine(local, "motor");
            using (var zip = Zip(false)) Preparacao.Extrair(zip, destino, CancellationToken.None);
            Confirmar(File.Exists(Path.Combine(destino, Preparacao.Pasta, "COPYING", "licenca.txt")));
            using (var zip = Zip(true))
                Recusar<InvalidDataException>(() => Preparacao.Extrair(zip, Path.Combine(raiz, "invalido"), CancellationToken.None));
            Confirmar(!File.Exists(Path.Combine(raiz, "invalido", "externo")));
            Recusar<IOException>(() => offline.Instalar(delegate { throw new Exception("Conflito ignorado."); },
                CancellationToken.None, delegate {}));
            var concluido = new Preparacao(raiz, node);
            Confirmar(!concluido.Pendente && !concluido.PrecisaRede);
            concluido.Instalar(delegate { throw new Exception("Transferência inesperada."); }, CancellationToken.None, delegate {});
            Console.WriteLine("OK: SHA-256, destinos, cancelamento, limpeza, ZIP, licencas, conflitos e reuso local.");
        }

        private static void Esperar(Func<bool> concluiu)
        {
            Stopwatch tempo = Stopwatch.StartNew();
            while (!concluiu())
            {
                if (tempo.Elapsed.TotalSeconds > 4) throw new Exception("Tempo esgotado no ensaio.");
                Thread.Sleep(20);
            }
        }

        private static void Main(string[] args)
        {
            string node = Servidor.Node(args[0]);
            if (String.IsNullOrEmpty(node)) throw new Exception("Requer uma instalação local do Node.js.");
            if (args.Length == 2 && (args[1] == "--integracao" || args[1] == "--pacote"))
            {
                string baseDeTeste = args[0];
                bool pacote = args[1] == "--pacote";
                if (pacote)
                {
                    // Sem download repetido. A única substituição é ler os
                    // arquivos oficiais locais em vez de abrir uma conexão.
                    string teste = AppDomain.CurrentDomain.BaseDirectory;
                    string extraido = Path.Combine(teste, "pacote");
                    ZipFile.ExtractToDirectory(Path.Combine(args[0], "Redact-Windows-x64-0.7.0.zip"), extraido);
                    baseDeTeste = Path.Combine(extraido, "Redact");
                    var plano = new Preparacao(baseDeTeste, null);
                    Confirmar(plano.FaltaNode && plano.FaltaMotor && plano.PrecisaRede);
                    plano.Instalar(delegate(Pacote arquivo, Stream destino, CancellationToken cancelar, Action<string> avisar) {
                        string nome = arquivo == Preparacao.Node ? "node/node.exe" :
                            arquivo == Preparacao.Licenca ? "node/LICENSE" : Preparacao.Pasta + ".zip";
                        using (var entrada = File.OpenRead(Path.Combine(args[0], ".local", nome)))
                            entrada.CopyTo(destino);
                    }, CancellationToken.None, delegate {});
                    node = Servidor.Node(baseDeTeste);
                }
                var pronto = new Preparacao(baseDeTeste, node);
                Confirmar(!pronto.Pendente);
                using (Servidor app = new Servidor())
                {
                    app.Iniciar(baseDeTeste, node);
                    try
                    {
                        Esperar(delegate { return app.Pronto || app.Ocupada; });
                        Confirmar(app.Pronto);
                        var pedido = (System.Net.HttpWebRequest)System.Net.WebRequest.Create(Servidor.Origem + "local/antivirus");
                        pedido.Proxy = null;
                        pedido.AllowAutoRedirect = false;
                        pedido.Timeout = 3000;
                        pedido.Headers.Add("X-Redact", "1");
                        pedido.Headers.Add("Sec-Fetch-Site", "same-origin");
                        using (var resposta = pedido.GetResponse())
                        using (var s = new StreamReader(resposta.GetResponseStream()))
                            Confirmar(s.ReadToEnd().Contains(pacote ? "\"state\":\"empty\"" : "\"state\":\"ready\""));
                    }
                    finally { app.Encerrar(); }
                    Esperar(delegate { return !app.Vivo; });
                }
                Console.WriteLine(pacote ? "OK: ZIP extraido, instalacao local limpa, servidor real e bases pendentes." :
                    "OK: servidor real, bases locais disponiveis e encerramento pelo iniciador.");
                return;
            }
            string raiz = AppDomain.CurrentDomain.BaseDirectory;
            string simulado = Path.Combine(raiz, "server.mjs");
            DirectoryInfo pasta = new DirectoryInfo(raiz);
            if (!pasta.Name.StartsWith("ensaio local-", StringComparison.Ordinal) ||
                pasta.Parent.FullName != Path.Combine(args[0], "iniciador") || File.Exists(simulado))
                throw new Exception("O ensaio só pode gravar em uma pasta temporária nova.");
            File.WriteAllText(simulado,
                "import {writeFileSync} from 'node:fs'\n" +
                "if(process.env.REDACT_LAUNCHER!=='1' || process.env.REDACT_PORT!=='4187')process.exit(2)\n" +
                "process.stdin.on('end',()=>writeFileSync('fim','ok')).resume()\n" +
                "console.log('DevnHack Redact  http://127.0.0.1:4187/')\n");
            using (Servidor app = new Servidor())
            {
                app.Iniciar(raiz, node);
                Esperar(delegate { return app.Pronto; });
                app.Encerrar();
                if (app.Pronto) throw new Exception("Prontidão incorreta ao encerrar.");
                Esperar(delegate { return !app.Vivo; });
                if (File.ReadAllText(Path.Combine(raiz, "fim")) != "ok") throw new Exception("EOF ausente.");
            }

            File.WriteAllText(simulado, "console.error('EADDRINUSE');process.exitCode=1\n");
            using (Servidor app = new Servidor())
            {
                app.Iniciar(raiz, node);
                Esperar(delegate { return !app.Vivo && app.Ocupada; });
                if (app.Pronto) throw new Exception("Prontidão incorreta com porta ocupada.");
            }

            File.WriteAllText(simulado,
                "import {writeFileSync} from 'node:fs'\n" +
                "process.stdin.resume();console.log('DevnHack Redact  http://127.0.0.1:9999/');setTimeout(()=>writeFileSync('divergente','ok'),140)\n");
            using (Servidor app = new Servidor())
            {
                app.Iniciar(raiz, node);
                Esperar(delegate { return File.Exists(Path.Combine(raiz, "divergente")); });
                if (app.Pronto) throw new Exception("Prontidão aceita na porta errada.");
                app.Encerrar();
                Esperar(delegate { return !app.Vivo; });
            }
            Console.WriteLine("OK: inicializacao privada, EOF, porta ocupada e porta divergente.");
            Configuracao(raiz, node);
        }
    }
}
