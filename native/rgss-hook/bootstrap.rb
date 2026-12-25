# yakusha runtime bootstrap for RPG Maker XP / VX / VX Ace.
#
# The hook DLL evaluates this file inside the game's Ruby VM right before
# RGSSGameMain starts. At that point the game scripts have not run yet, so the
# bootstrap only installs a Kernel#load_data wrapper; the first load after the
# scripts are up also patches the string constants in Vocab (menu labels such
# as "New Game" live in script source, not in Data/).
#
# Two runtime facts shape this file:
#
# 1. RGSSEval hands the source over as ASCII-8BIT, so YAKUSHA_ROOT (a path that
#    may contain Japanese characters) is ASCII-8BIT too. File.* then tries to
#    convert it to UTF-8 and raises Encoding::UndefinedConversionError, which
#    would silently disable the whole dictionary. The bytes are UTF-8, so the
#    fix is to re-tag them.
# 2. The embedded interpreters are old (1.8 for XP and VX, 1.9.2 for VX Ace),
#    so this file avoids method-level rescue, define_singleton_method and
#    unguarded force_encoding. A syntax error here is silent: RGSSEval returns
#    0 and the game simply runs untranslated.
#
# dictionary.txt holds one entry per line: base64(source) <TAB> base64(target),
# both UTF-8. Lines with an empty target are not written by install --native.

YAKUSHA_PATH = YAKUSHA_ROOT.dup
YAKUSHA_PATH.force_encoding("UTF-8") if YAKUSHA_PATH.respond_to?(:force_encoding)

module Yakusha
  DICT_PATH = File.join(YAKUSHA_PATH, "yakusha", "native", "dictionary.txt")
  LOG_PATH = File.join(YAKUSHA_PATH, "yakusha", "native", "rgss-hook.log")
  MAX_DEPTH = 64

  @dictionary = {}
  @loaded = false
  @replacements = 0
  @hooks_installed = false
  @draw_hooked = false
  @draw_hits = 0
  @text_size_patched = false
  @font_set = false

  def self.log(message)
    begin
      File.open(LOG_PATH, "ab") { |file| file.write(message + "\n") }
    rescue Exception
    end
  end

  def self.decode(text)
    begin
      value = text.unpack("m")[0]
      value = value.force_encoding("UTF-8") if value.respond_to?(:force_encoding)
      value
    rescue Exception
      ""
    end
  end

  def self.dictionary
    return @dictionary if @loaded
    @loaded = true
    begin
      unless File.exist?(DICT_PATH)
        log("dictionary missing: " + DICT_PATH)
        return @dictionary
      end
      File.open(DICT_PATH, "rb") do |file|
        file.each_line do |line|
          line = line.chomp
          next if line.empty?
          parts = line.split("\t")
          next if parts.length < 2
          source = decode(parts[0])
          target = decode(parts[1])
          next if source.empty? || target.empty?
          @dictionary[source] = target
        end
      end
    rescue Exception => error
      log("dictionary unreadable: " + error.class.to_s)
      return @dictionary
    end
    log("dictionary loaded: " + @dictionary.size.to_s + " entries")
    @dictionary
  end

  # VX copies actor.name into @name at setup and Marshal stores it verbatim.
  # Keep database defaults in the save's original language. Resolve a display
  # name only for the matching actor, never by rewriting a loaded save graph.
  def self.install_vx_names(actors)
    return unless defined?(Game_Actor) && actors.is_a?(Array)
    return unless Game_Actor.method_defined?(:name)
    @vx_names = {}
    actors.each_with_index do |actor, id|
      next unless actor && actor.respond_to?(:name)
      name = actor.name
      next unless name.is_a?(String) && dictionary[name]
      @vx_names[id] = [name.dup, dictionary[name]]
    end
    return false if @vx_names.empty?
    return true if Game_Actor.method_defined?(:yakusha_saved_name)
    Game_Actor.class_eval do
      alias yakusha_saved_name name
      def name
        Yakusha.vx_display_name(@actor_id, yakusha_saved_name)
      end
    end
    true
  end

  def self.vx_display_name(id, value)
    pair = @vx_names && @vx_names[id]
    pair && pair[0] == value ? pair[1].dup : value
  end

  def self.translate(value, depth = 0)
    return value if depth > MAX_DEPTH
    case value
    when String
      replacement = dictionary[value]
      if replacement.nil?
        value
      else
        @replacements += 1
        replacement
      end
    when Array
      index = 0
      while index < value.length
        value[index] = translate(value[index], depth + 1)
        index += 1
      end
      value
    when Hash
      value.each_key do |key|
        value[key] = translate(value[key], depth + 1)
      end
      value
    else
      if value.respond_to?(:instance_variables)
        value.instance_variables.each do |name|
          current = value.instance_variable_get(name)
          translated = translate(current, depth + 1)
          value.instance_variable_set(name, translated) unless translated.equal?(current)
        end
      end
      value
    end
  end

  # Text a script draws never passes through load_data: the label is a Ruby
  # string built at draw time (Vocab::File + " 11"), so the only place to catch
  # it is Bitmap#draw_text. Exact matches win; a trailing number is translated
  # by translating the label in front of it, which covers "ファイル 1" through
  # "ファイル 30" with a single dictionary row.
  def self.translate_drawn(text)
    trace_drawn(text)
    dict = dictionary
    direct = dict[text]
    unless direct.nil?
      @draw_hits = @draw_hits + 1
      log("first drawn string translated: " + text) if @draw_hits == 1
      return direct
    end
    if text =~ /\A(.*?)([ ]*)([0-9]+)\z/
      head = $1
      space = $2
      number = $3
      fixed = dict[head]
      return fixed + space + number unless fixed.nil?
    end
    text
  end

  # Off by default: set YAKUSHA_DRAW_TRACE=1 in the environment before launch
  # to see which strings actually reach Bitmap#draw_text. Games with a custom
  # bitmap-font renderer never call it, and this is how we tell them apart.
  def self.trace_drawn(text)
    return unless ENV["YAKUSHA_DRAW_TRACE"] == "1"
    @drawn_names = {} if @drawn_names.nil?
    return if @drawn_names.key?(text)
    @drawn_names[text] = true
    log("drawn: " + text) if @drawn_names.size <= 50
  end

  # Menu labels live in Vocab: VX Ace stores them as constants, VX and XP as
  # zero-argument methods. Both are handled, and only values that are in the
  # dictionary are touched.
  def self.patch_vocab
    return unless defined?(Vocab)
    constants = 0
    begin
      Vocab.constants.each do |name|
        begin
          value = Vocab.const_get(name)
          next unless value.is_a?(String)
          translated = dictionary[value]
          next if translated.nil?
          Vocab.send(:remove_const, name)
          Vocab.const_set(name, translated)
          constants += 1
        rescue Exception
        end
      end
    rescue Exception
    end
    methods = 0
    begin
      Vocab.singleton_methods.each do |name|
        begin
          value = Vocab.send(name)
          next unless value.is_a?(String)
          next if dictionary[value].nil?
          original = Vocab.method(name)
          singleton = class << Vocab; self; end
          singleton.send(:define_method, name) do
            translated = Yakusha.dictionary[original.call]
            translated.nil? ? original.call : translated
          end
          methods += 1
        rescue Exception
        end
      end
    rescue Exception
    end
    log("vocab patched: " + constants.to_s + " constants, " + methods.to_s + " methods")
  end

  # A drawn string is translated where it is drawn. Every draw goes through one
  # hash lookup, and the alias keeps the engine's own implementation in place,
  # so a miss costs nothing and no drawing behaviour changes.
  def self.install_draw_hook
    return if @draw_hooked
    return unless defined?(Bitmap)
    begin
      Bitmap.class_eval do
        unless method_defined?(:yakusha_original_draw_text) || private_method_defined?(:yakusha_original_draw_text)
          alias_method :yakusha_original_draw_text, :draw_text
        end
        def draw_text(*args)
          index = 0
          while index < args.length
            if args[index].is_a?(String)
              args[index] = Yakusha.translate_drawn(args[index])
              break
            end
            index += 1
          end
          yakusha_original_draw_text(*args)
        end
      end
      @draw_hooked = true
      log("draw_text hook installed")
    rescue Exception => error
      log("draw_text hook failed: " + error.class.to_s)
    end
  end

  # RGSS1's Bitmap#text_size returns a zero-width Rect for a translated
  # character when the active font has no glyph for it. Window_Message then
  # creates Bitmap.new(0, 16) and RGSS aborts with "failed to create bitmap",
  # or line 207 raises while adding the zero width. Keep a conservative width
  # so the message window can finish laying out the line. Rect#== raises when
  # handed nil, so the nil checks must use nil? rather than == nil.
  def self.install_text_size_fallback
    return if @text_size_patched
    return unless defined?(Bitmap)
    begin
      Bitmap.class_eval do
        unless method_defined?(:yakusha_original_text_size) || private_method_defined?(:yakusha_original_text_size)
          alias_method :yakusha_original_text_size, :text_size
        end
        def text_size(str)
          begin
            rect = yakusha_original_text_size(str)
          rescue Exception
            rect = nil
          end
          width = 0
          unless rect.nil?
            begin
              width = rect.width.to_i
            rescue Exception
              width = 0
            end
          end
          if !str.nil? && str.length > 0 && width <= 0
            width = str.length * 12
            width = 12 if width <= 0
            rect = Rect.new(0, 0, width, 18)
          end
          rect
        end
      end
      @text_size_patched = true
      log("text_size fallback installed")
    rescue Exception => error
      log("text_size fallback failed: " + error.class.to_s)
    end
  end

  # RGSS1's default font (MS Gothic) has no simplified-Chinese glyphs, so a
  # translated line draws as an empty message window. Keep a game's own font
  # when it already looks Chinese-capable; otherwise switch the default to a
  # font Windows ships that covers both Japanese and simplified Chinese.
  def self.install_font
    return if @font_set
    return unless defined?(Font)
    return if dictionary.empty?
    begin
      current = Font.default_name.to_s
      # RGSS1 reports the Japanese default with full-width letters
      # (ＭＳ Ｐゴシック), so match both spellings.
      if current.empty? || current =~ /(MS Gothic|MS PGothic|MS UI Gothic|Arial|Verdana|Tahoma|ＭＳ Ｐゴシック|ＭＳ ゴシック|ＭＳ ＵＩ Ｇｏｔｈｉｃ|Meiryo|Yu Gothic)/i
        Font.default_name = "Microsoft YaHei UI"
      end
      @font_set = true
      log("font set: " + Font.default_name.to_s)
    rescue Exception => error
      log("font set failed: " + error.class.to_s)
    end
  end

  # Vocab only exists once the game scripts have loaded, so this is retried on
  # every load_data call until it succeeds.
  def self.install_hooks
    install_draw_hook
    install_font
    install_text_size_fallback
    return if @hooks_installed
    return unless defined?(Vocab)
    patch_vocab
    @hooks_installed = true
  end

  def self.replacements
    @replacements
  end
end

module Kernel
  begin
    unless method_defined?(:yakusha_original_load_data) || private_method_defined?(:yakusha_original_load_data)
      alias yakusha_original_load_data load_data
    end
  rescue Exception
  end

  def load_data(name)
    before = Yakusha.replacements
    data = yakusha_original_load_data(name)
    begin
      if name.to_s =~ /(?:\A|[\\\/])Actors\.rvdata\z/i && Yakusha.install_vx_names(data)
        defaults = data.map { |actor| actor && actor.instance_variable_get(:@name) }
        begin
          Yakusha.translate(data)
        ensure
          data.each_with_index do |actor, id|
            actor.instance_variable_set(:@name, defaults[id]) if actor && defaults[id]
          end
        end
      elsif name.to_s !~ /(?:\A|[\\\/])Save\d+\.(?:rxdata|rvdata2?)\z/i
        Yakusha.translate(data)
      end
    rescue Exception => error
      Yakusha.log("translate failed: " + error.class.to_s)
    end
    Yakusha.log("load_data " + name.to_s + " +" + (Yakusha.replacements - before).to_s)
    begin
      Yakusha.install_hooks
    rescue Exception => error
      Yakusha.log("hooks failed: " + error.class.to_s)
    end
    data
  end
end

Yakusha.install_draw_hook
Yakusha.log("bootstrap ready")
