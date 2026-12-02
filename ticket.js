const {
    SlashCommandBuilder,
    PermissionsBitField,
    ChannelType,
    ActionRowBuilder,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
} = require('discord.js');
const axios = require('axios');
const {
    normalizeTicketButtons,
    createTicketPanelRow,
    getPanelSettings,
    buildPanelEmbed,
    TICKET_SYSTEMS,
} = require('../utils/ticketPanel');
const { API_URL, PREMIUM_FEATURES, hasPremiumFeature } = require('../utils/premium');

const DEFAULT_PANEL_TEXT = 'Escolha uma opção abaixo para abrir seu ticket.';
const DEFAULT_OPEN_TEXT = 'Olá <@{user}>, a moderação (<@&{mod_role}>) foi avisada. Em breve alguém te atenderá.';
function addButtonOptions(subcommand) {
    for (let slot = 1; slot <= 5; slot++) {
        subcommand.addStringOption(option =>
            option
                .setName(`botao_${slot}`)
                .setDescription(`Nome do botão ${slot}; deixe em branco para não usar este espaço`)
                .setMaxLength(80)
                .setRequired(false));
    }
    return subcommand;
}

function addEditorTextInputs(modal, config, prefix, textPlaceholder) {
    const isPanel = prefix !== 'ticket_open';
    const currentTitle = config[`${prefix}_title`] ?? (isPanel ? config.ticket_panel_title : null);
    const titleInput = new TextInputBuilder()
        .setCustomId('title')
        .setLabel('Título (opcional)')
        .setStyle(TextInputStyle.Short)
        .setMaxLength(256)
        .setRequired(false)
        .setPlaceholder('Deixe vazio para manter o título atual');
    if (currentTitle) titleInput.setValue(currentTitle.slice(0, 256));

    const currentText = config[`${prefix}_text`] ??
        (isPanel ? config.ticket_panel_text : null) ??
        textPlaceholder;
    const textInput = new TextInputBuilder()
        .setCustomId('text')
        .setLabel(prefix === 'ticket_open' ? 'Texto (use {user}, {mod_role}, {order_type})' : 'Texto do embed')
        .setStyle(TextInputStyle.Paragraph)
        .setMaxLength(4000)
        .setRequired(true)
        .setValue(currentText.slice(0, 4000));

    const thumbnailInput = new TextInputBuilder()
        .setCustomId('thumbnail')
        .setLabel('URL da miniatura (opcional)')
        .setStyle(TextInputStyle.Short)
        .setMaxLength(400)
        .setRequired(false)
        .setPlaceholder('Deixe vazio para manter a miniatura atual');
    const currentThumbnail = config[`${prefix}_thumbnail`] ??
        (isPanel ? config.ticket_panel_thumbnail : null) ??
        config.ticket_thumbnail;
    if (currentThumbnail) thumbnailInput.setValue(currentThumbnail.slice(0, 400));

    modal.addComponents(
        new ActionRowBuilder().addComponents(titleInput),
        new ActionRowBuilder().addComponents(textInput),
        new ActionRowBuilder().addComponents(thumbnailInput),
    );
}

async function showEmbedEditor(interaction, config, prefix, customId, title, premium) {
    const modal = new ModalBuilder()
        .setCustomId(customId)
        .setTitle(title);
    addEditorTextInputs(
        modal,
        config,
        prefix,
        prefix === 'ticket_open' ? DEFAULT_OPEN_TEXT : DEFAULT_PANEL_TEXT,
    );

    if (premium) {
        const colorInput = new TextInputBuilder()
            .setCustomId('color')
            .setLabel('Cor HEX do embed')
            .setStyle(TextInputStyle.Short)
            .setMaxLength(7)
            .setRequired(true)
            .setValue(config[`${prefix}_color`] || config.ticket_panel_color || '#2f3136')
            .setPlaceholder('#aabbcc');
        modal.addComponents(new ActionRowBuilder().addComponents(colorInput));
    }

    await interaction.showModal(modal);
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName('ticket')
        .setDescription('Configura e publica painéis independentes de pedidos e suporte')
        .setDefaultMemberPermissions(PermissionsBitField.Flags.Administrator)
        .addSubcommand(subcommand =>
            subcommand
                .setName('setup')
                .setDescription('Configura a categoria e cargo de moderação')
                .addChannelOption(option =>
                    option.setName('category')
                        .setDescription('Categoria onde os tickets serão criados')
                        .addChannelTypes(ChannelType.GuildCategory)
                        .setRequired(true))
                .addRoleOption(option =>
                    option.setName('mod_role')
                        .setDescription('Cargo de moderação com acesso aos tickets')
                        .setRequired(true)))
        .addSubcommand(subcommand =>
            addButtonOptions(subcommand
                .setName('configurar_pedidos')
                .setDescription('Define de 1 a 5 botões personalizados para pedidos')))
        .addSubcommand(subcommand =>
            addButtonOptions(subcommand
                .setName('configurar_suporte')
                .setDescription('Define de 1 a 5 botões personalizados para suporte')))
        .addSubcommand(subcommand =>
            subcommand
                .setName('mensagem_painel')
                .setDescription('Define o texto padrão dos painéis (use \\n para pular linha)')
                .addStringOption(option =>
                    option.setName('texto')
                        .setDescription('Texto que será usado como padrão')
                        .setRequired(true))
                .addStringOption(option =>
                    option.setName('foto_url')
                        .setDescription('URL da miniatura (opcional)')
                        .setRequired(false)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('editar_painel')
                .setDescription('Edita o embed legado compartilhado pelos painéis'))
        .addSubcommand(subcommand =>
            subcommand
                .setName('editar_painel_pedidos')
                .setDescription('Edita somente o embed do painel de pedidos'))
        .addSubcommand(subcommand =>
            subcommand
                .setName('editar_painel_suporte')
                .setDescription('Edita somente o embed do painel de suporte'))
        .addSubcommand(subcommand =>
            subcommand
                .setName('mensagem_abertura')
                .setDescription('Define a mensagem dentro de cada ticket')
                .addStringOption(option =>
                    option.setName('texto')
                        .setDescription('Use {user}, {mod_role}, {order_type} e \\n para pular linha')
                        .setRequired(true))
                .addStringOption(option =>
                    option.setName('foto_url')
                        .setDescription('URL da miniatura (opcional)')
                        .setRequired(false)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('editar_abertura')
                .setDescription('Edita o embed enviado dentro de novos tickets'))
        .addSubcommand(subcommand =>
            subcommand
                .setName('panel')
                .setDescription('Publica um painel independente de pedidos ou suporte')
                .addStringOption(option =>
                    option.setName('tipo')
                        .setDescription('Escolha qual painel publicar')
                        .addChoices(
                            { name: 'Pedidos', value: 'pedidos' },
                            { name: 'Suporte', value: 'suporte' },
                        )
                        .setRequired(true)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('preview')
                .setDescription('Visualiza um painel antes de publicá-lo')
                .addStringOption(option =>
                    option.setName('tipo')
                        .setDescription('Qual painel visualizar')
                        .addChoices(
                            { name: 'Pedidos', value: 'pedidos' },
                            { name: 'Suporte', value: 'suporte' },
                        )
                        .setRequired(true))),

    async execute(interaction) {
        const subcommand = interaction.options.getSubcommand();
        const guildId = interaction.guildId;

        try {
            const response = await axios.get(`${API_URL}/guilds/${guildId}`);
            const config = response.data.error ? {} : response.data;

            if (subcommand === 'setup') {
                const category = interaction.options.getChannel('category');
                const modRole = interaction.options.getRole('mod_role');
                await axios.post(`${API_URL}/guilds/${guildId}`, {
                    ticket_category: category.id,
                    ticket_mod_role: modRole.id,
                });
                await interaction.reply({
                    content: '✅ Categoria e cargo de moderação configurados com sucesso!',
                    ephemeral: true,
                });
                return;
            }

            if (subcommand === 'configurar_pedidos' || subcommand === 'configurar_suporte') {
                const isOrders = subcommand === 'configurar_pedidos';
                const field = isOrders ? 'ticket_order_buttons' : 'ticket_support_buttons';
                const buttons = Array.from({ length: 5 }, (_, index) =>
                    interaction.options.getString(`botao_${index + 1}`)?.trim() || null);
                try {
                    normalizeTicketButtons(buttons, { requireOne: true });
                } catch (validationError) {
                    await interaction.reply({
                        content: `❌ ${validationError.message} Os espaços não preenchidos ficam vazios.`,
                        ephemeral: true,
                    });
                    return;
                }

                await axios.post(`${API_URL}/guilds/${guildId}`, { [field]: buttons });
                await interaction.reply({
                    content: `✅ Botões de ${isOrders ? 'pedidos' : 'suporte'} salvos. Espaços não preenchidos permanecerão vazios. Use \`/ticket preview\` para conferir antes de publicar.`,
                    ephemeral: true,
                });
                return;
            }

            if (subcommand === 'editar_painel' ||
                subcommand === 'editar_painel_pedidos' ||
                subcommand === 'editar_painel_suporte' ||
                subcommand === 'editar_abertura') {
                const isPanel = subcommand !== 'editar_abertura';
                const system = subcommand === 'editar_painel_pedidos'
                    ? 'pedidos'
                    : subcommand === 'editar_painel_suporte'
                        ? 'suporte'
                        : null;
                const prefix = system
                    ? TICKET_SYSTEMS[system].prefix
                    : isPanel ? 'ticket_panel' : 'ticket_open';
                const customId = system
                    ? `ticket_edit_panel:${TICKET_SYSTEMS[system].key}`
                    : isPanel ? 'ticket_edit_panel' : 'ticket_edit_open';
                const premium = await hasPremiumFeature(
                    interaction.user.id,
                    guildId,
                    PREMIUM_FEATURES.EMBED_COLOR,
                    interaction.client,
                );
                const editorConfig = system
                    ? { ...config, [`${prefix}_color`]: config[`${prefix}_color`] || config.ticket_panel_color }
                    : config;
                await showEmbedEditor(
                    interaction,
                    editorConfig,
                    prefix,
                    customId,
                    system
                        ? `Editar painel de ${TICKET_SYSTEMS[system].label}`
                        : isPanel ? 'Editar embed do painel' : 'Editar embed do ticket',
                    premium,
                );
                return;
            }

            if (subcommand === 'mensagem_painel') {
                const text = interaction.options.getString('texto').replace(/\\n/g, '\n');
                const photo = interaction.options.getString('foto_url');
                await axios.post(`${API_URL}/guilds/${guildId}`, {
                    ticket_panel_text: text,
                    ticket_panel_thumbnail: photo || config.ticket_panel_thumbnail || config.ticket_thumbnail,
                });
                await interaction.reply({
                    content: '✅ Texto padrão do painel salvo. Use `/ticket panel` para publicar os painéis configurados.',
                    ephemeral: true,
                });
                return;
            }

            if (subcommand === 'mensagem_abertura') {
                const text = interaction.options.getString('texto').replace(/\\n/g, '\n');
                const photo = interaction.options.getString('foto_url');
                await axios.post(`${API_URL}/guilds/${guildId}`, {
                    ticket_open_text: text,
                    ticket_open_thumbnail: photo || config.ticket_open_thumbnail || config.ticket_thumbnail,
                });
                await interaction.reply({
                    content: '✅ Mensagem interna do ticket salva com sucesso!',
                    ephemeral: true,
                });
                return;
            }

            if (subcommand === 'preview' || subcommand === 'panel') {
                const selectedType = interaction.options.getString('tipo');
                const systems = [selectedType];
                const panels = systems
                    .map(system => ({ system, settings: getPanelSettings(config, system) }))
                    .filter(panel => panel.settings.buttons.some(Boolean));

                if (panels.length === 0) {
                    const selectedSystem = selectedType === 'pedidos' ? 'pedidos' : 'suporte';
                    await interaction.reply({
                        content: `❌ Configure pelo menos um botão de ${selectedSystem} usando \`/ticket configurar_${selectedSystem}\`.`,
                        ephemeral: true,
                    });
                    return;
                }

                const payloads = panels.map(({ system, settings }) => ({
                    embeds: [buildPanelEmbed(settings)],
                    components: [createTicketPanelRow({
                        system: TICKET_SYSTEMS[system].key,
                        buttons: settings.buttons,
                    })],
                }));

                if (subcommand === 'preview') {
                    await interaction.reply({ ...payloads[0], ephemeral: true });
                    return;
                }

                await interaction.deferReply({ ephemeral: true });
                let legacyPanels = [];
                let couldInspectLegacyPanels = true;
                try {
                    const messages = await interaction.channel.messages.fetch({ limit: 100 });
                    legacyPanels = [...messages.filter(message => {
                        if (message.author.id !== interaction.client.user.id) return false;
                        const ids = message.components.flatMap(row =>
                            row.components.map(component => component.customId));
                        return ids.includes('open_orders') && ids.includes('open_ticket');
                    }).values()];
                } catch (error) {
                    couldInspectLegacyPanels = false;
                    console.error('Não foi possível procurar painéis antigos para separá-los:', error);
                }
                for (let index = 0; index < legacyPanels.length; index++) {
                    const payload = payloads[Math.min(index, payloads.length - 1)];
                    await legacyPanels[index].edit(payload);
                }
                for (const payload of payloads.slice(Math.min(legacyPanels.length, payloads.length))) {
                    await interaction.channel.send(payload);
                }
                const sentLabel = TICKET_SYSTEMS[selectedType].label;
                const migrationMessage = legacyPanels.length
                    ? ' Painéis antigos combinados foram separados.'
                    : couldInspectLegacyPanels ? '' : ' Não foi possível verificar painéis antigos sem permissão de histórico.';
                await interaction.editReply({
                    content: `✅ Painel de ${sentLabel} publicado.${migrationMessage}`,
                });
                return;
            }
        } catch (error) {
            console.error(`Erro ao executar /ticket ${subcommand}:`, error);
            const content = '❌ Não foi possível concluir a operação. Verifique a conexão com a API e as permissões do bot.';
            if (interaction.deferred || interaction.replied) {
                await interaction.editReply({ content });
            } else {
                await interaction.reply({ content, ephemeral: true });
            }
        }
    },
};

