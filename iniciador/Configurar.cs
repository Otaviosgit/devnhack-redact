using System;
using System.Drawing;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace DevnHack
{
    internal sealed class Configurar : Form
    {
        private readonly Button iniciar = new Button();
        private readonly Button cancelar = new Button();
        private readonly Label estado = new Label();
        private readonly Preparacao plano;
        private CancellationTokenSource operacao;

        internal Configurar(Preparacao plano)
        {
            this.plano = plano;
            Text = "DevnHack Redact · Primeira configuração";
            StartPosition = FormStartPosition.CenterParent;
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = MinimizeBox = ShowIcon = false;
            AutoScaleDimensions = new SizeF(96F, 96F);
            AutoScaleMode = AutoScaleMode.Dpi;
            ClientSize = new Size(542, 494);
            BackColor = SystemInformation.HighContrast ? SystemColors.Window : Color.FromArgb(14, 16, 15);
            ForeColor = SystemInformation.HighContrast ? SystemColors.WindowText : Color.FromArgb(245, 246, 242);
            var titulo = new Label();
            titulo.SetBounds(22, 18, 498, 42);
            titulo.Font = new Font("Segoe UI", 15F, FontStyle.Bold);
            titulo.Text = "Preparar o Redact neste computador";
            var resumo = new Label();
            resumo.SetBounds(22, 70, 498, 296);
            resumo.Font = new Font("Segoe UI", 10.5F);
            string itens = "";
            if (plano.FaltaNode)
                itens += "Node.js 24.24.0 e licença  ·  87 MiB\r\n" +
                    "nodejs.org e raw.githubusercontent.com  →  .local\\node\r\n\r\n";
            if (plano.FaltaMotor)
                itens += "ClamAV 1.5.5  ·  " + (plano.ZipLocal ? "ZIP local" : "216 MiB de download") +
                    "  ·  896 MiB extraídos\r\n" +
                    (plano.ZipLocal ? "Pacote da pasta .local" : "Cisco-Talos no GitHub e sua rede de distribuição") +
                    "  →  .local\\motor\r\n\r\n";
            resumo.Text = itens +
                (plano.PrecisaRede ?
                    "Os sites de download recebem seu IP. Nenhum arquivo seu ou hash de análise será enviado.\r\n\r\n" :
                    "O pacote já está no disco. Esta etapa não precisa de internet.\r\n\r\n") +
                "Destino local na pasta do Redact. O SHA-256 será conferido antes do uso. Nenhum serviço será instalado no Windows. " +
                "As assinaturas do antivírus exigem outra ação no navegador.";
            estado.SetBounds(22, 367, 498, 56);
            estado.AccessibleRole = AccessibleRole.StatusBar;
            estado.Font = new Font("Segoe UI", 10F, FontStyle.Bold);
            estado.Text = plano.FaltaMotor ? "Reserve 1,3 GiB livres para esta etapa." : "Reserve 100 MiB livres para esta etapa.";

            iniciar.SetBounds(22, 428, 293, 44);
            iniciar.Text = plano.PrecisaRede ? "&Baixar e configurar" : "&Configurar pacote local";
            cancelar.SetBounds(328, 428, 192, 44);
            cancelar.Text = "&Cancelar";
            foreach (var botao in new[] { iniciar, cancelar })
            {
                botao.Font = new Font("Segoe UI", 10F, FontStyle.Bold);
                botao.Cursor = Cursors.Hand;
                if (!SystemInformation.HighContrast) botao.FlatStyle = FlatStyle.Flat;
            }
            if (!SystemInformation.HighContrast)
            {
                iniciar.BackColor = titulo.ForeColor = Color.FromArgb(177, 255, 54);
                iniciar.ForeColor = BackColor;
            }
            Controls.AddRange(new Control[] { titulo, resumo, estado, iniciar, cancelar });
            iniciar.Click += delegate { Executar(); };
            cancelar.Click += delegate { Close(); };
            cancelar.TabIndex = 0;
            iniciar.TabIndex = 1;
            CancelButton = cancelar;
            cancelar.DialogResult = DialogResult.None;
        }

        private async void Executar()
        {
            if (operacao != null) return;
            iniciar.Enabled = false;
            operacao = new CancellationTokenSource();
            var token = operacao.Token;
            IProgress<string> progresso = new Progress<string>(texto => {
                if (!IsDisposed && operacao != null && !token.IsCancellationRequested) estado.Text = texto;
            });
            bool feito = false;
            try
            {
                await Task.Run(() => plano.Instalar(Preparacao.Baixar, token, progresso.Report));
                feito = true;
            }
            catch (Exception)
            {
                estado.Text = "Não foi possível concluir. Confira a conexão, a integridade do pacote e o espaço em disco. Nenhum arquivo foi substituído.";
            }
            finally
            {
                operacao.Dispose();
                operacao = null;
            }
            if (token.IsCancellationRequested) DialogResult = DialogResult.Cancel;
            else if (feito) DialogResult = DialogResult.OK;
            else iniciar.Enabled = true;
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            base.OnFormClosing(e);
            if (operacao == null || e.CloseReason != CloseReason.UserClosing) return;
            e.Cancel = true;
            cancelar.Enabled = false;
            estado.Text = "Cancelando e limpando a pasta temporária…";
            operacao.Cancel();
        }
    }
}
