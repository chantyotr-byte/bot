const { SlashCommandBuilder } = require('discord.js');
const axios = require('axios');
const { API_URL, getInternalApiHeaders, isPrimaryOwner } = require('../utils/premium');

function getErrorDetails(error) {
    if (error.response) {
        const detail = error.response.data?.error || error.response.statusText;
        return `API respondeu ${error.response.status}${detail ? `: ${detail}` : ''}`;
    }
    return error.message || 'erro desconhecido';
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName('premium')
        .setDescription('Gerencia o acesso às funcionalidades Premium')
        .addSubcommand(subcommand =>
            subcommand
                .setName('liberar_usuario')
                .setDescription('Libera Premium para uma conta do Discord')
                .addUserOption(option =>
                    option.setName('usuario')
                        .setDescription('Conta que receberá o acesso')
                        .setRequired(true)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('remover_usuario')
                .setDescription('Remove o Premium de uma conta')
                .addUserOption(option =>
                    option.setName('usuario')
                        .setDescription('Conta que perderá o acesso')
                        .setRequired(true)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('liberar_servidor')
                .setDescription('Libera Premium para um servidor')
                .addStringOption(option =>
                    option.setName('servidor_id')
                        .setDescription('ID do servidor que receberá o acesso')
                        .setMinLength(17)
                        .setMaxLength(20)
                        .setRequired(true)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('remover_servidor')
                .setDescription('Remove o Premium de um servidor')
                .addStringOption(option =>
                    option.setName('servidor_id')
                        .setDescription('ID do servidor que perderá o acesso')
                        .setMinLength(17)
                        .setMaxLength(20)
                        .setRequired(true)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('status')
                .setDescription('Mostra o acesso Premium da sua conta e deste servidor')),

    async execute(interaction) {
        if (!isPrimaryOwner(interaction.user.id, interaction.client)) {
            return interaction.reply({
                content: '❌ Somente a proprietária principal do bot pode consultar ou gerenciar acessos Premium.',
                ephemeral: true,
            });
        }

        const subcommand = interaction.options.getSubcommand();
        if (subcommand === 'status') {
            await interaction.deferReply({ ephemeral: true });
            try {
                const response = await axios.get(`${API_URL}/premium/access`, {
                    params: {
                        userId: interaction.user.id,
                        ...(interaction.guildId ? { guildId: interaction.guildId } : {}),
                    },
                    headers: getInternalApiHeaders(),
                });
                const owner = isPrimaryOwner(interaction.user.id, interaction.client);
                const guildPremium = response?.data.guildPremium === true;
                const userPremium = response?.data.userPremium === true;
                await interaction.editReply({
                    content: `Acesso da sua conta: **${owner ? 'proprietária (ilimitado)' : userPremium ? 'Premium' : 'gratuito'}**.${interaction.guildId ? `\nAcesso deste servidor: **${guildPremium ? 'Premium' : 'gratuito'}**.` : ''}`,
                });
            } catch (error) {
                console.error('Não foi possível consultar o acesso Premium:', getErrorDetails(error));
                await interaction.editReply({
                    content: `❌ Não foi possível consultar o acesso Premium. ${getErrorDetails(error)}`,
                });
            }
            return;
        }

        const isUser = subcommand.endsWith('_usuario');
        const scope = isUser ? 'user' : 'guild';
        const subjectId = isUser
            ? interaction.options.getUser('usuario').id
            : interaction.options.getString('servidor_id').trim();
        if (!/^\d{17,20}$/.test(subjectId)) {
            return interaction.reply({
                content: '❌ Informe um ID válido do Discord.',
                ephemeral: true,
            });
        }

        await interaction.deferReply({ ephemeral: true });
        try {
            if (subcommand.startsWith('liberar_')) {
                await axios.post(`${API_URL}/premium/access`, {
                    scope,
                    subject_id: subjectId,
                    granted_by: interaction.user.id,
                }, { headers: getInternalApiHeaders() });
                await interaction.editReply({
                    content: `✅ Acesso Premium liberado para ${isUser ? `<@${subjectId}>` : `o servidor \`${subjectId}\``}.`,
                });
            } else {
                const response = await axios.delete(
                    `${API_URL}/premium/access/${scope}/${subjectId}`,
                    { headers: getInternalApiHeaders() },
                );
                await interaction.editReply({
                    content: response.data.removed
                        ? `✅ Acesso Premium removido de ${isUser ? `<@${subjectId}>` : `o servidor \`${subjectId}\``}.`
                        : 'ℹ️ Esse acesso Premium não estava liberado.',
                });
            }
        } catch (error) {
            console.error('Não foi possível atualizar o acesso Premium:', getErrorDetails(error));
            await interaction.editReply({
                content: `❌ Não foi possível atualizar o acesso Premium. ${getErrorDetails(error)}`,
            });
        }
    },
};
