const { SlashCommandBuilder, PermissionsBitField, ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder } = require('discord.js');
const { PREMIUM_FEATURES, hasPremiumFeature } = require('../utils/premium');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('embed')
        .setDescription('Cria uma mensagem customizada (Embed) no canal')
        .setDefaultMemberPermissions(PermissionsBitField.Flags.Administrator),
    
    async execute(interaction) {
        let premium;
        try {
            premium = await hasPremiumFeature(
                interaction.user.id,
                interaction.guildId,
                PREMIUM_FEATURES.EMBED_COLOR,
                interaction.client,
            );
        } catch (error) {
            console.error('Não foi possível verificar o acesso Premium para criar um embed:', error);
            await interaction.reply({
                content: '❌ Não foi possível verificar as permissões Premium. Tente novamente mais tarde.',
                ephemeral: true,
            });
            return;
        }

        const modal = new ModalBuilder()
            .setCustomId('embed_builder_modal')
            .setTitle('Criar Embed Customizado');

        const titleInput = new TextInputBuilder()
            .setCustomId('embed_title')
            .setLabel('Título do Embed')
            .setStyle(TextInputStyle.Short)
            .setMaxLength(256)
            .setRequired(false);

        const descriptionInput = new TextInputBuilder()
            .setCustomId('embed_description')
            .setLabel('Descrição (Texto principal)')
            .setStyle(TextInputStyle.Paragraph)
            .setMaxLength(4000)
            .setRequired(true);

        const thumbnailInput = new TextInputBuilder()
            .setCustomId('embed_thumbnail')
            .setLabel('URL da Foto (Miniatura à direita)')
            .setStyle(TextInputStyle.Short)
            .setMaxLength(400)
            .setRequired(false);

        modal.addComponents(
            new ActionRowBuilder().addComponents(titleInput),
            new ActionRowBuilder().addComponents(descriptionInput),
            new ActionRowBuilder().addComponents(thumbnailInput)
        );
        if (premium) {
            const colorInput = new TextInputBuilder()
                .setCustomId('embed_color')
                .setLabel('Cor HEX (ex.: #ff0000)')
                .setStyle(TextInputStyle.Short)
                .setMaxLength(7)
                .setRequired(true)
                .setPlaceholder('#ffffff');
            modal.addComponents(new ActionRowBuilder().addComponents(colorInput));
        }

        await interaction.showModal(modal);
    },
};
