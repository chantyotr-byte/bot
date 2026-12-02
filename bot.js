const { PermissionFlagsBits, SlashCommandBuilder } = require('discord.js');
const axios = require('axios');
const { PREMIUM_FEATURES, hasPremiumFeature } = require('../utils/premium');

const MAX_AVATAR_SIZE = 10 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set([
    'image/gif',
    'image/jpeg',
    'image/png',
    'image/webp',
]);
const ALLOWED_ATTACHMENT_HOSTS = new Set([
    'cdn.discordapp.com',
    'media.discordapp.net',
]);

class AvatarInputError extends Error {}

function describeError(error) {
    if (error.response) {
        return `HTTP ${error.response.status}${error.response.statusText ? ` ${error.response.statusText}` : ''}`;
    }
    return error.message || 'erro desconhecido';
}

async function downloadAvatar(attachment) {
    const contentType = attachment.contentType?.split(';')[0].trim().toLowerCase();
    if (!ALLOWED_IMAGE_TYPES.has(contentType)) {
        throw new AvatarInputError('Envie uma imagem PNG, JPG, WEBP ou GIF.');
    }
    if (attachment.size > MAX_AVATAR_SIZE) {
        throw new AvatarInputError('A imagem deve ter no máximo 10 MB.');
    }

    let url;
    try {
        url = new URL(attachment.url);
    } catch {
        throw new AvatarInputError('Não foi possível validar o arquivo enviado.');
    }
    if (url.protocol !== 'https:' || !ALLOWED_ATTACHMENT_HOSTS.has(url.hostname)) {
        throw new AvatarInputError('O arquivo precisa ser enviado como anexo nesta interação.');
    }

    const response = await axios.get(attachment.url, {
        responseType: 'arraybuffer',
        timeout: 15_000,
        maxContentLength: MAX_AVATAR_SIZE,
        maxBodyLength: MAX_AVATAR_SIZE,
        maxRedirects: 0,
    });
    const image = Buffer.from(response.data);
    if (image.length === 0 || image.length > MAX_AVATAR_SIZE) {
        throw new AvatarInputError('O arquivo está vazio ou excede o limite de 10 MB.');
    }
    return image;
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName('bot')
        .setDescription('Configura o perfil do bot neste servidor')
        .addSubcommand(subcommand =>
            subcommand
                .setName('avatar')
                .setDescription('Define um avatar Premium exclusivo deste servidor')
                .addAttachmentOption(option =>
                    option.setName('imagem')
                        .setDescription('Imagem PNG, JPG, WEBP ou GIF, até 10 MB')
                        .setRequired(true)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('restaurar_avatar')
                .setDescription('Restaura o avatar global do bot neste servidor')),

    async execute(interaction) {
        if (!interaction.inGuild() || !interaction.guild) {
            return interaction.reply({
                content: '❌ Este comando só pode ser usado dentro de um servidor.',
                ephemeral: true,
            });
        }
        if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
            return interaction.reply({
                content: '❌ É necessário ter a permissão **Gerenciar servidor** para alterar o perfil do bot.',
                ephemeral: true,
            });
        }

        const subcommand = interaction.options.getSubcommand();
        await interaction.deferReply({ ephemeral: true });

        if (subcommand === 'avatar') {
            let premium;
            try {
                premium = await hasPremiumFeature(
                    interaction.user.id,
                    interaction.guildId,
                    PREMIUM_FEATURES.GUILD_BOT_AVATAR,
                    interaction.client,
                );
            } catch (error) {
                console.error('Não foi possível verificar o Premium para o avatar do bot:', describeError(error));
                await interaction.editReply({
                    content: '❌ Não foi possível verificar o Premium agora. Tente novamente em instantes.',
                });
                return;
            }

            if (!premium) {
                await interaction.editReply({
                    content: '🔒 Alterar o avatar do bot por servidor é uma função Premium. O Premium pode estar ativo na sua conta ou neste servidor.',
                });
                return;
            }
        }

        try {
            if (subcommand === 'restaurar_avatar') {
                await interaction.guild.members.editMe({
                    avatar: null,
                    reason: `Avatar por servidor restaurado por ${interaction.user.id}`,
                });
                await interaction.editReply({
                    content: '✅ Avatar global do bot restaurado neste servidor. Outros servidores não foram alterados.',
                });
                return;
            }

            const attachment = interaction.options.getAttachment('imagem', true);
            const avatar = await downloadAvatar(attachment);
            await interaction.guild.members.editMe({
                avatar,
                reason: `Avatar por servidor atualizado por ${interaction.user.id}`,
            });
            await interaction.editReply({
                content: '✅ Avatar do bot atualizado somente neste servidor. O avatar global e os outros servidores não foram alterados.',
            });
        } catch (error) {
            if (error instanceof AvatarInputError) {
                await interaction.editReply({ content: `❌ ${error.message}` });
                return;
            }
            console.error('Não foi possível atualizar o avatar do bot neste servidor:', describeError(error));
            await interaction.editReply({
                content: '❌ Não foi possível atualizar o avatar do bot neste servidor. Verifique a imagem ou tente novamente.',
            });
        }
    },
};
