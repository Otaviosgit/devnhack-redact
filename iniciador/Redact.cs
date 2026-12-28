// DevnHack Redact · iniciador nativo para Windows com .NET Framework.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Windows.Forms;

[assembly: AssemblyTitle("Abrir Redact")]
[assembly: AssemblyProduct("DevnHack Redact")]
[assembly: AssemblyCompany("DevnHack")]
[assembly: AssemblyVersion("0.7.0.0")]

namespace DevnHack
{
    // A confirmação vem do stdout do próprio filho, nunca de uma consulta a um
    // endereço que outro programa possa ter reservado antes da inicialização.
    internal sealed class Servidor : IDisposable
    {
        internal const string Origem = "http://127.0.0.1:4187/";
        private readonly Process filho = new Process();
        private volatile bool escutando;
        private volatile bool ocupada;
        private bool iniciado;
        private bool encerrando;

        internal bool Ocupada { get { return ocupada; } }
        internal bool Vivo { get { return iniciado && !filho.HasExited; } }
        internal bool Pronto { get { return escutando && !ocupada && !encerrando && Vivo; } }

        internal static string Node(string raiz)
        {
            string local = Path.Combine(raiz, ".local", "node", "node.exe");
            string sistema = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "nodejs", "node.exe");
            if (File.Exists(local)) return local;
            if (Path.IsPathRooted(sistema) && File.Exists(sistema)) return sistema;
            return null;
        }

        internal void Iniciar(string raiz, string node)
        {
            if (iniciado || !Path.IsPathRooted(node) || !File.Exists(node) ||
                !File.Exists(Path.Combine(raiz, "server.mjs"))) throw new FileNotFoundException();

            ProcessStartInfo info = new ProcessStartInfo(node, "server.mjs");
            info.WorkingDirectory = raiz;
            info.UseShellExecute = false;
            info.CreateNoWindow = true;
            info.WindowStyle = ProcessWindowStyle.Hidden;
            info.RedirectStandardInput = true;
            info.RedirectStandardOutput = true;
            info.RedirectStandardError = true;
            // Não propague opções do runtime, proxies ou credenciais do ambiente.
            info.EnvironmentVariables.Clear();
            foreach (string chave in new[] { "SystemRoot", "WINDIR", "TEMP", "TMP" })
            {
                string valor = Environment.GetEnvironmentVariable(chave);
                if (!String.IsNullOrEmpty(valor)) info.EnvironmentVariables[chave] = valor;
            }
            info.EnvironmentVariables["PATH"] = Environment.SystemDirectory;
            info.EnvironmentVariables["REDACT_PORT"] = "4187";
            info.EnvironmentVariables["REDACT_LAUNCHER"] = "1";
            filho.StartInfo = info;
            filho.OutputDataReceived += delegate(object sender, DataReceivedEventArgs e) {
                if (e.Data == "DevnHack Redact  " + Origem) escutando = true;
            };
            filho.ErrorDataReceived += delegate(object sender, DataReceivedEventArgs e) {
                if (e.Data != null && e.Data.Contains("EADDRINUSE")) ocupada = true;
            };
            iniciado = filho.Start();
            if (!iniciado) throw new InvalidOperationException();
            filho.BeginOutputReadLine();
            filho.BeginErrorReadLine();
        }

        internal void Encerrar()
        {
            if (!iniciado || encerrando) return;
            encerrando = true;
            // O Node observa EOF neste pipe exclusivo, fecha a escuta e termina
            // a limpeza da análise atual. Não se encerram processos por porta.
            try { filho.StandardInput.Close(); }
            catch (IOException) { }
            catch (InvalidOperationException) { }
        }

        public void Dispose()
        {
            Encerrar();
            filho.Dispose();
        }
    }

    internal sealed class Painel : Form
    {
        private readonly Servidor servidor = new Servidor();
        private readonly Timer relogio = new Timer { Interval = 180 };
        private readonly Stopwatch espera = Stopwatch.StartNew();
        private readonly Label estado = new Label();
        private readonly Label ajuda = new Label();
        private readonly Button abrir = new Button();
        private readonly Button encerrar = new Button();
        private readonly Color destaque = SystemInformation.HighContrast ? SystemColors.WindowText : Color.FromArgb(177, 255, 54);
        private bool aberto, encerrando, falhou;

        internal Painel()
        {
            Text = "DevnHack Redact · Controle local";
            StartPosition = FormStartPosition.CenterScreen;
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            ShowIcon = false;
            AutoScaleDimensions = new SizeF(96F, 96F);
            AutoScaleMode = AutoScaleMode.Dpi;
            ClientSize = new Size(504, 282);
            BackColor = SystemInformation.HighContrast ? SystemColors.Window : Color.FromArgb(14, 16, 15);
            ForeColor = SystemInformation.HighContrast ? SystemColors.WindowText : Color.FromArgb(245, 246, 242);

            Label marca = new Label();
            Texto(marca, 21, 28, 11F, true);
            marca.ForeColor = destaque;
            marca.Text = "DevnHack Redact   /   127.0.0.1";
            Texto(estado, 57, 48, 17F, true);
            estado.Text = "Iniciando o servidor local…";
            estado.AccessibleRole = AccessibleRole.StatusBar;
            Texto(ajuda, 108, 92, 10.5F, false);
            ajuda.Text = "O navegador abrirá assim que o Redact estiver pronto.";

            Botao(abrir, 24, 263, "&Abrir no navegador");
            Botao(encerrar, 301, 179, "&Encerrar");
            abrir.Enabled = false;
            if (!SystemInformation.HighContrast)
            {
                abrir.BackColor = destaque;
                abrir.ForeColor = BackColor;
            }
            abrir.Click += delegate { Abrir(); };
            encerrar.Click += delegate { Close(); };
            AcceptButton = abrir;
            CancelButton = encerrar;
            Shown += delegate { Iniciar(); };
            relogio.Tick += delegate { Conferir(); };
        }

        private void Texto(Label campo, int y, int altura, float tamanho, bool forte)
        {
            campo.SetBounds(24, y, 456, altura);
            campo.Font = new Font("Segoe UI", tamanho, forte ? FontStyle.Bold : FontStyle.Regular);
            campo.UseMnemonic = false;
            Controls.Add(campo);
        }

        private void Botao(Button botao, int x, int largura, string titulo)
        {
            botao.SetBounds(x, 212, largura, 44);
            botao.Text = titulo;
            botao.Font = new Font("Segoe UI", 10F, FontStyle.Bold);
            botao.Cursor = Cursors.Hand;
            if (!SystemInformation.HighContrast)
            {
                botao.FlatStyle = FlatStyle.Flat;
                botao.FlatAppearance.BorderColor = Color.FromArgb(85, 88, 85);
            }
            Controls.Add(botao);
        }

        private void Iniciar()
        {
            try
            {
                string raiz = AppDomain.CurrentDomain.BaseDirectory;
                if (raiz.StartsWith(@"\\") || new DriveInfo(Path.GetPathRoot(raiz)).DriveType == DriveType.Network)
                {
                    Erro("Mova a pasta do Redact para um disco local e privado antes de iniciar o serviço.");
                    return;
                }
                if (!Environment.Is64BitProcess || Environment.GetEnvironmentVariable("PROCESSOR_ARCHITECTURE") != "AMD64")
                {
                    Erro("Este iniciador requer Windows x64. Use Redact.html para a triagem local sem o ClamAV.");
                    return;
                }
                var plano = new Preparacao(raiz, Servidor.Node(raiz));
                if (plano.Pendente)
                {
                    using (var janela = new Configurar(plano))
                        if (janela.ShowDialog(this) != DialogResult.OK) { Close(); return; }
                    if (new Preparacao(raiz, Servidor.Node(raiz)).Pendente) throw new IOException();
                }
                servidor.Iniciar(raiz, Servidor.Node(raiz));
                espera.Restart();
                relogio.Start();
            }
            catch (IOException)
            {
                Erro("Confira se a pasta .local está completa, íntegra e sem redirecionamentos. O Redact não substitui componentes existentes. Use uma nova pasta local em caso de conflito.");
            }
            catch (Exception)
            {
                Erro("Confira se o Redact está completo e se o Windows permite iniciar o Node.js local.");
            }
        }

        private void Erro(string motivo)
        {
            falhou = true;
            servidor.Encerrar();
            relogio.Stop();
            abrir.Enabled = false;
            estado.Text = "Servidor local indisponível";
            ajuda.Text = motivo;
        }

        private void Conferir()
        {
            if (encerrando)
            {
                if (!servidor.Vivo) Close();
                return;
            }
            if (!servidor.Vivo)
            {
                Erro(servidor.Ocupada ?
                    "A porta 4187 está ocupada. Se o Redact já estiver aberto, use a janela existente. Nenhum outro serviço foi encerrado." :
                    "O servidor parou. Confira os arquivos da aplicação, o Node.js 24 e a disponibilidade da porta 4187.");
                return;
            }
            if (!aberto && servidor.Pronto)
            {
                aberto = true;
                abrir.Enabled = true;
                abrir.Focus();
                estado.Text = "Servidor local ativo";
                Abrir();
            }
            else if (!aberto && espera.Elapsed.TotalSeconds > 20)
            {
                Erro("O servidor não confirmou a inicialização. Confira os arquivos da aplicação e tente novamente.");
            }
        }

        private void Abrir()
        {
            if (!servidor.Pronto) return;
            ajuda.Text = "Em Downloads, escolha o arquivo para verificar com o ClamAV. Mantenha esta janela aberta durante o uso. Ao terminar, clique em Encerrar.";
            try
            {
                using (Process navegador = Process.Start(new ProcessStartInfo(Servidor.Origem + "#downloads") { UseShellExecute = true })) { }
            }
            catch (Exception)
            {
                ajuda.Text = "Não foi possível abrir o navegador padrão. Acesse " + Servidor.Origem + "#downloads enquanto esta janela estiver aberta.";
            }
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            base.OnFormClosing(e);
            servidor.Encerrar();
            if (e.CloseReason != CloseReason.UserClosing || !servidor.Vivo) return;
            e.Cancel = true;
            if (encerrando) return;
            encerrando = true;
            estado.Text = "Encerrando o servidor…";
            if (!falhou) ajuda.Text = "Aguarde a conclusão de eventuais análises e a limpeza dos arquivos temporários.";
            abrir.Enabled = encerrar.Enabled = false;
            relogio.Start();
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                relogio.Dispose();
                servidor.Dispose();
            }
            base.Dispose(disposing);
        }

        [STAThread]
        private static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            bool exclusivo;
            using (var mutex = new System.Threading.Mutex(false, @"Local\DevnHack.Redact.Launcher.4187", out exclusivo))
            {
                if (!exclusivo)
                {
                    MessageBox.Show("A janela de controle do Redact já está aberta. Use Abrir no navegador nessa janela.",
                        "DevnHack Redact", MessageBoxButtons.OK, MessageBoxIcon.Information);
                    return;
                }
                Application.Run(new Painel());
            }
        }
    }
}
