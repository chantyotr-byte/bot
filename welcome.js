const { SlashCommandBuilder, PermissionsBitField } = require('discord.js');
const axios = require('axios');
const { normalizeEmbedColor } = require('../utils/embedColor');
const {
    PREMIUM_FEATURES,
    getInternalApiHeaders,
    hasPremiumFeature,
} = require('../utils/premium');

const API_URL = process.env.API_URL || 'http://localhost:3000/api';

async function saveGuildConfig(guildId, updates) {
    const requestConfig = Object.keys(updates).some(field => field.endsWith('_color'))
        ? { headers: getInternalApiHeaders() }
        : undefined;
    await axios.post(`${API_URL}/guilds/${guildId}`, updates, requestConfig);
    const response = await axios.get(`${API_URL}/guilds/${guildId}`);

    for (const [field, expectedValue] of Object.entries(updates)) {
        if (response.data[field] !== expectedValue) {
            throw new Error(`A API não confirmou o salvamento de ${field}.`);
        }
    }
}

function getErrorDetails(error) {
    if (error.response) {
        const detail = error.response.data?.error || error.response.statusText;
        return `API respondeu ${error.response.status}${detail ? `: ${detail}` : ''}`;
    }

    return error.message || 'Erro desconhecido';
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName('welcome')
        .setDescription('Configura o sistema de boas-vindas do servidor')
        .setDefaultMemberPermissions(PermissionsBitField.Flags.Administrator)
        .addSubcommand(subcommand =>
            subcommand
                .setName('channel')
                .setDescription('Define o canal onde as mensagens serão enviadas')
                .addChannelOption(option =>
                    option.setName('target_channel')
                        .setDescription('O canal de boas-vindas')
                        .setRequired(true)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('message')
                .setDescription('Define a mensagem (use {user} para o membro e {server} para o servidor)')
                .addStringOption(option =>
                    option.setName('text')
                        .setDescription('O texto de boas-vindas')
                        .setRequired(true)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('thumbnail')
                .setDescription('Define a foto (miniatura) que vai na mensagem de boas vindas')
                .addStringOption(option =>
                    option.setName('url')
                        .setDescription('A URL da imagem')
                        .setRequired(true)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('color')
                .setDescription('Define a cor HEX do embed de boas-vindas')
                .addStringOption(option =>
                    option.setName('hex')
                        .setDescription('Cor HEX de seis dígitos, por exemplo #FF0000')
                        .setRequired(true))),
    
    async execute(interaction) {
        const subcommand = interaction.options.getSubcommand();
        const guildId = interaction.guild.id;

        try {
            let updates;
            let successMessage;
            if (subcommand === 'channel') {
                const channel = interaction.options.getChannel('target_channel');
                updates = { welcome_channel: channel.id };
                successMessage = `Canal de boas-vindas definido para ${channel}.`;
            } else if (subcommand === 'message') {
                const text = interaction.options.getString('text').replace(/\\n/g, '\n');
                updates = { welcome_message: text };
                successMessage = `Mensagem de boas-vindas atualizada para:\n${text}`;
            } else if (subcommand === 'thumbnail') {
                const url = interaction.options.getString('url');
                updates = { welcome_thumbnail: url };
                successMessage = 'Foto de boas-vindas atualizada com sucesso!';
            } else if (subcommand === 'color') {
                const premium = await hasPremiumFeature(
                    interaction.user.id,
                    guildId,
                    PREMIUM_FEATURES.EMBED_COLOR,
                    interaction.client,
                );
                if (!premium) {
                    return interaction.reply({
                        content: '🔒 Alterar a cor dos embeds de boas-vindas é uma funcionalidade Premium.',
                        ephemeral: true,
                    });
                }

                let color;
                try {
                    color = normalizeEmbedColor(interaction.options.getString('hex'));
                } catch {
                    return interaction.reply({
                        content: 'Cor inválida. Informe um código HEX de seis dígitos, como `#FF0000`.',
                        ephemeral: true,
                    });
                }
                updates = { welcome_color: color };
                successMessage = `Cor das boas-vindas salva: ${color}.`;
            }

            await interaction.deferReply({ ephemeral: true });
            await saveGuildConfig(guildId, updates);
            await interaction.editReply({ content: successMessage });
        } catch (error) {
            console.error(`Erro ao salvar configuração de boas-vindas (${subcommand}): ${getErrorDetails(error)}`);
            const errorReply = {
                content: `❌ Não foi possível salvar as configurações de boas-vindas. ${getErrorDetails(error)}`,
                ephemeral: true,
            };
            if (interaction.deferred || interaction.replied) {
                await interaction.editReply(errorReply);
            } else {
                await interaction.reply(errorReply);
            }
        }
    },
};
